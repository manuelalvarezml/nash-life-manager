"""Publish only the tested static site, using the GitHub OIDC session."""
import mimetypes
import os
from pathlib import Path
import subprocess
import time
from urllib.error import URLError
from urllib.parse import quote
from urllib.request import urlopen


ROOT_FILES = {'index.html', 'manifest.webmanifest', 'nash-icon.svg', 'icons.svg', 'favicon.svg'}


def website(root):
    files = {}
    for item in sorted(root.rglob('*')):
        key = item.relative_to(root).as_posix()
        if item.is_symlink() or (key not in ROOT_FILES and key != 'assets' and not key.startswith('assets/')):
            raise ValueError(f'Unexpected website entry: {key}')
        if item.is_file():
            files[key] = item.read_bytes()
    if not files.get('index.html') or not any(k.startswith('assets/') for k in files):
        raise ValueError('Incomplete website')
    return files


def require_current_main():
    head = subprocess.check_output(
        ['gh', 'api', f"repos/{os.environ['GITHUB_REPOSITORY']}/git/ref/heads/main", '--jq', '.object.sha'], text=True)
    if head.strip() != os.environ['GITHUB_SHA']:
        raise RuntimeError('A newer commit is on main. Stopping this release.')


def publish(files, session, env):
    plan = session.client('pricing-plan-manager', region_name='us-east-1').get_subscription(
        arn=env['WEB_PLAN'])['subscription']
    if plan['status'] != 'ACTIVE' or plan['planTier'] != 'FREE':
        raise RuntimeError('The website free plan must be active before publishing')
    s3 = session.client('s3')
    require_current_main()
    # Keep the previous entry point usable until all new assets have landed.
    for key in sorted(files, key=lambda key: (key == 'index.html', not key.startswith('assets/'))):
        if key == 'index.html':
            require_current_main()
        s3.put_object(Bucket=env['WEB_BUCKET'], Key=key, Body=files[key],
                      ContentType=mimetypes.guess_type(key)[0] or 'application/octet-stream',
                      CacheControl='public,max-age=31536000,immutable' if key.startswith('assets/') else 'no-cache',
                      ServerSideEncryption='AES256')
    cdn = session.client('cloudfront')
    result = cdn.create_invalidation(
        DistributionId=env['DISTRIBUTION'],
        InvalidationBatch={'Paths': {'Quantity': 1, 'Items': ['/*']},
                           'CallerReference': f"nash-{env['GITHUB_RUN_ID']}-{env['GITHUB_RUN_ATTEMPT']}"})
    cdn.get_waiter('invalidation_completed').wait(
        DistributionId=env['DISTRIBUTION'], Id=result['Invalidation']['Id'],
        WaiterConfig={'Delay': 5, 'MaxAttempts': 60})


def verify(files, url):
    for key, expected in files.items():
        path = '' if key == 'index.html' else quote(key)
        for attempt in range(5):
            try:
                with urlopen(url + '/' + path, timeout=15) as response:
                    if response.status == 200 and response.read() == expected:
                        break
            except URLError:
                if attempt == 4:
                    raise
            if attempt == 4:
                raise RuntimeError(f'Production differs from the tested artifact: {key}')
            time.sleep(5)


if __name__ == '__main__':
    import boto3
    files = website(Path('site'))
    publish(files, boto3.Session(), os.environ)
    verify(files, os.environ['WEB_URL'].rstrip('/'))
    print(f"Verified {len(files)} website files on CloudFront for {os.environ['GITHUB_SHA']}.")
