"""Scheduled, read-only checks. Never forward payloads or exception details."""
import datetime as dt
import json
import os
import re
import sqlite3
import urllib.request

STATE = '/nash/ops/state'
HOOK = '/nash/ops/slack'
LABELS = ('site', 'health', 'database', 'API', 'worker', 'live', 'AI',
          'sweep', 'scheduled task', 'telemetry')


def probe(name, check, failed):
    try:
        if check():
            return
    except Exception:
        pass
    failed.add(name)


def database(session, env):
    session.client('dynamodb').get_item(
        TableName=env['TABLE'], Key={k: {'S': 'OPS#PROBE'} for k in ('pk', 'sk')},
        ProjectionExpression='pk')
    session.client('s3').list_objects_v2(
        Bucket=env['BUCKET'], Prefix='ops-probe/', MaxKeys=1)
    with sqlite3.connect(':memory:') as db:
        return db.execute('select 1').fetchone() == (1,)


def healthy(url, api):
    with urllib.request.urlopen(url, timeout=30 if api else 6) as response:
        body = response.read(65536)
        if response.status != 200:
            return False
        if not api:
            return b'id="root"' in body
        value = json.loads(body)
        return (value.get('service') == 'nash' and value.get('status') == 'ok'
                and value.get('core', {}).get('engine') == 'rust')


def signals(session, env, now):
    failed = set()
    probe('site', lambda: healthy(env['URL'], False), failed)
    probe('health', lambda: healthy(env['URL'] + '/api/health', True), failed)
    probe('database', lambda: database(session, env), failed)
    cw = session.client('cloudwatch')

    def metric(label, namespace, name, dimensions, minutes=30, heartbeat=False):
        try:
            points = cw.get_metric_statistics(
                Namespace=namespace, MetricName=name,
                Dimensions=[dict(Name=k, Value=v) for k, v in dimensions.items()],
                StartTime=now - dt.timedelta(minutes=minutes), EndTime=now,
                Statistics=['Sum'], Period=60)['Datapoints']
            if any(p['Sum'] > 0 for p in points) != heartbeat:
                failed.add(label)
        except Exception:
            failed.add('telemetry')

    metric('API', 'AWS/ApiGateway', '5xx', {'ApiId': env['API']})
    for label in ('API', 'worker', 'live'):
        for counter in ('Errors', 'Throttles'):
            metric(label, 'AWS/Lambda', counter, {'FunctionName': 'nash-' + label.lower()})
    for label in ('worker', 'AI'):
        metric(label, 'Nash/Ops', label, {})
    metric('sweep', 'AWS/Events', 'SuccessfulInvocationAttempts',
           {'RuleName': env['SWEEP']}, 10, True)
    # Require delivery since the last due UTC slot, allowing 10 min for metrics.
    due = now - dt.timedelta(minutes=10)
    slot = max((due - dt.timedelta(days=d)).replace(hour=h, minute=0, second=0,
               microsecond=0) for d in (0, 1) for h in (2, 11, 17, 23)
               if d or h <= due.hour)
    metric('scheduled task', 'AWS/Events', 'SuccessfulInvocationAttempts',
           {'RuleName': env['SYNC']}, int((now-slot).total_seconds()/60)+1, True)
    return failed


def message(old, new):
    lines = []
    for title, changes in [('failure', new-old), ('recovery', old-new)]:
        names = [name for name in LABELS if name in changes]
        if names:
            lines.append(title + ' · ' + ', '.join(names))
    return '\n'.join(lines)


def post(ssm, text):
    url = ssm.get_parameter(Name=HOOK, WithDecryption=True)['Parameter']['Value']
    if not re.fullmatch(r'https://hooks.slack.com/services/[\w-]+/[\w-]+/[\w-]+', url):
        raise ValueError()
    request = urllib.request.Request(url, json.dumps({'text': text}).encode(),
                                     {'Content-Type': 'application/json'})
    with urllib.request.urlopen(request, timeout=6) as response:
        if response.read(16).strip() != b'ok':
            raise ValueError()


def run(session, mode):
    ssm = session.client('ssm')
    if mode == 'deployment':
        post(ssm, 'Nash · production deployment verified')
        return True
    if mode == 'drill':
        for old, new in [(set(), set(LABELS)), (set(LABELS), set())]:
            post(ssm, 'Nash · TEST · ' + message(old, new))
        return True
    current = signals(session, os.environ, dt.datetime.now(dt.timezone.utc))
    if mode == 'inspect':
        return sorted(current)
    if mode != 'poll':
        raise ValueError()
    try:
        old = set(json.loads(ssm.get_parameter(Name=STATE)['Parameter']['Value']))
    except ssm.exceptions.ParameterNotFound:
        old = set()
    # Missing telemetry cannot prove that an incident resolved.
    if 'telemetry' in current:
        current |= old - {'site', 'health', 'database'}
    update = message(old, current)
    if update:
        post(ssm, 'Nash · ' + update)
        ssm.put_parameter(Name=STATE, Type='String', Value=json.dumps(sorted(current)),
                          Overwrite=True)
    return True


def handler(event, context):
    import boto3
    try:
        return run(boto3.Session(), event['mode'])
    except Exception:
        raise RuntimeError('Nash monitor failed') from None
