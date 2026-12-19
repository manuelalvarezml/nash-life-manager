"""Run on the release Mac from the Nash project root."""
import json
from pathlib import Path
from urllib.parse import urlparse

import boto3

session = boto3.Session(profile_name='manueldev', region_name='us-east-2')
cf = session.client('cloudformation')
account = session.client('sts').get_caller_identity()['Account']
out = json.loads(Path('deploy/cloud/outputs.json').read_text())
stack = cf.describe_stacks(StackName='nash-prod')['Stacks'][0]
actual = {item['OutputKey']: item['OutputValue'] for item in stack['Outputs']}
if any(actual[k] != out[k] for k in ('Table', 'DataBucket', 'Url', 'ApiUrl')):
    raise SystemExit('Release outputs do not match')
rules = {r['LogicalResourceId']: r['PhysicalResourceId'] for r in
         cf.list_stack_resources(StackName='nash-prod')['StackResourceSummaries']}
env = dict(TABLE=out['Table'], BUCKET=out['DataBucket'], URL=out['Url'].rstrip('/'),
           API=urlparse(out['ApiUrl']).hostname.split('.')[0],
           SWEEP=rules['Sweep'], SYNC=rules['FinanceSync'])
resources = {}


def resource(key, kind, **props):
    resources[key] = dict(Type='AWS::'+kind, Properties=props)
    return {'Fn::GetAtt': [key, 'Arn']}


def allow(action, target, **extra):
    return dict(Effect='Allow', Action=action, Resource=target, **extra)


region = 'us-east-2:' + account
prefix = 'arn:aws:ssm:' + region + ':parameter/nash/ops/'
logs = '/aws/lambda/nash-ops'
resource('Logs', 'Logs::LogGroup', LogGroupName=logs, RetentionInDays=7)
role = resource('Role', 'IAM::Role', AssumeRolePolicyDocument={
    'Version': '2012-10-17', 'Statement': [dict(Effect='Allow', Action='sts:AssumeRole',
    Principal={'Service': 'lambda.amazonaws.com'})]}, Policies=[dict(
        PolicyName='NashChecks', PolicyDocument=dict(Version='2012-10-17', Statement=[
            allow('ssm:GetParameter', prefix+'slack'),
            allow(['ssm:GetParameter', 'ssm:PutParameter'], prefix+'state'),
            allow('cloudwatch:GetMetricStatistics', '*'),
            allow('dynamodb:GetItem', 'arn:aws:dynamodb:'+region+':table/'+env['TABLE'],
                  Condition={'ForAllValues:StringEquals': {'dynamodb:LeadingKeys': ['OPS#PROBE']}}),
            allow('s3:ListBucket', 'arn:aws:s3:::'+env['BUCKET'],
                  Condition={'StringEquals': {'s3:prefix': 'ops-probe/'}}),
            allow(['logs:CreateLogStream', 'logs:PutLogEvents'],
                  'arn:aws:logs:'+region+':log-group:'+logs+':*')
        ]))])
fn = resource('Monitor', 'Lambda::Function', FunctionName='nash-ops', Role=role,
              Runtime='python3.12', Handler='index.handler', Timeout=90, MemorySize=256,
              Environment={'Variables': env},
              Code={'ZipFile': Path(__file__).with_name('monitor.py').read_text()})
ai = ['live_create_failed', 'live_sideband_stopped', 'brief_summary_failed',
      'question_engine_llm_error', 'module_discovery_chat_error', 'decomposer_llm_error',
      'background_synthesis_error', 'discovery_chat_error', 'ingest_audio_transcription_failed']
for function in ('api', 'worker', 'live'):
    for metric, events in [('AI', ai), ('worker', ['job_failed', 'live_finalize_failed',
                                                    'scheduled_sync_failed'])]:
        pattern = '{ ' + ' || '.join('$.event = "'+event+'"' for event in events) + ' }'
        resource(function.title()+metric, 'Logs::MetricFilter',
                 LogGroupName='/aws/lambda/nash-'+function, FilterPattern=pattern,
                 MetricTransformations=[dict(MetricName=metric, MetricNamespace='Nash/Ops',
                                             MetricValue='1')])
timer = resource('Timer', 'Events::Rule', ScheduleExpression='rate(15 minutes)',
                 Targets=[dict(Id='monitor', Arn=fn, Input='{"mode":"poll"}')])
resource('Invoke', 'Lambda::Permission', FunctionName=fn, Action='lambda:InvokeFunction',
         Principal='events.amazonaws.com', SourceArn=timer)
name = 'nash-ops'
params = dict(StackName=name, TemplateBody=json.dumps(dict(Resources=resources)),
              Capabilities=['CAPABILITY_IAM'])
try:
    cf.create_stack(**params)
    action = 'create'
except cf.exceptions.AlreadyExistsException:
    try:
        cf.update_stack(**params)
    except cf.exceptions.ClientError as error:
        if 'No updates' in str(error):
            raise SystemExit(0)
        raise
    action = 'update'
cf.get_waiter('stack_'+action+'_complete').wait(StackName=name, WaiterConfig={'Delay': 5})
