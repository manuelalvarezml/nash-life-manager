"""Manual Mac entry point. Never called by Actions."""
import json
import subprocess
import sys


def release(execute, notify, args):
    execute([sys.executable, 'deploy/cloud/publish.py', *args], check=True)
    execute([sys.executable, 'deploy/cloud/verify.py'], check=True)
    notify()


def invoke(mode):
    import boto3
    client = boto3.Session(profile_name='manueldev', region_name='us-east-2').client('lambda')
    response = client.invoke(FunctionName='nash-ops', Payload=json.dumps({'mode': mode}).encode())
    if 'FunctionError' in response:
        raise SystemExit('Monitoring invocation failed')
    result = json.load(response['Payload'])
    if mode == 'inspect':
        print(result)
    elif result is not True:
        raise SystemExit('Delivery not confirmed')


if __name__ == '__main__':
    if sys.argv[1:] in (['--drill'], ['--inspect']):
        invoke(sys.argv[1][2:])
    elif sys.platform == 'darwin' and sys.argv[1:2] == ['publish']:
        release(subprocess.run, lambda: invoke('deployment'), sys.argv[2:])
    else:
        raise SystemExit('Use --inspect, --drill or publish [publisher arguments] on Mac')
