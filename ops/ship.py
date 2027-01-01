"""Submit reviewed web changes and wait for GitHub to publish them."""
import argparse
import json
from pathlib import Path
import subprocess
import time
import uuid

ROOT = Path(__file__).resolve().parents[1]
REPO = "manuelalvarezml/nash-life-manager"


def run(*args, cwd=ROOT):
    return subprocess.check_output(args, cwd=cwd, text=True).strip()


def api(endpoint):
    return json.loads(run("gh", "api", f"repos/{REPO}/{endpoint}"))


def check_run(sha, event, branch):
    """Wait for this exact commit, not the last successful run for the branch."""
    for _ in range(120):
        runs = api(f"actions/workflows/checks.yml/runs?event={event}&head_sha={sha}")["workflow_runs"]
        match = next((r for r in runs if r["head_sha"] == sha and r["head_branch"] == branch
                      and r["head_repository"]["full_name"] == REPO), None)
        if match and match["status"] == "completed":
            print(match["html_url"], flush=True)
            if match["conclusion"] != "success":
                raise SystemExit("Nash checks did not pass. Stopping release.")
            return str(match["id"])
        time.sleep(8)
    raise SystemExit("Timed out waiting for Nash checks.")


def require_main(sha):
    if api("commits/main")["sha"] != sha:
        raise SystemExit("Main changed. Review the new version before publishing.")


def validate(paths):
    if not paths:
        raise SystemExit("Specify the reviewed files.")
    for name in paths:
        p = Path(name)
        if (p.is_absolute() or '..' in p.parts or p.is_symlink() or
                not p.parts or p.parts[0] != 'frontend' or
                p.suffix not in {'.css', '.tsx', '.ts', '.mjs', '.js', '.svg', '.webp',
                                 '.png', '.html', '.webmanifest', '.json'} or
                any(part in {'node_modules', 'dist'} or part.startswith('.') for part in p.parts)):
            raise SystemExit(f"Expected a reviewed frontend source file: {name}")


def propose(title, files):
    validate(files)
    if run('git', 'branch', '--show-current') != 'main' or run('git', 'diff', '--cached', '--name-only'):
        raise SystemExit("Start on main with an empty staging area.")
    if run('git', 'remote', 'get-url', '--push', 'origin') not in (
            f'https://github.com/{REPO}.git', f'git@github.com:{REPO}.git'):
        raise SystemExit("Unexpected push destination.")
    require_main(run("git", "rev-parse", "HEAD"))
    branch = 'codex/web-' + uuid.uuid4().hex[:12]
    run('git', 'switch', '-c', branch)
    run('git', '--literal-pathspecs', 'add', '--', *files)
    names = run('git', 'diff', '--cached', '--name-only').splitlines()
    validate(names)
    if not set(names).issubset(files):
        raise SystemExit("Review unexpected staged files before continuing.")
    run('git', 'diff', '--cached', '--check')
    run('git', '-c', 'user.email=217270852+manuelalvarezml@users.noreply.github.com',
        'commit', '-m', title)
    run('git', 'push', '-u', 'origin', branch)
    url = run('gh', 'pr', 'create', '--repo', REPO, '--base', 'main', '--head', branch,
              '--title', title, '--body', 'Nash web update. Merge after Nash checks pass.')
    print(url, flush=True)
    return int(url.split('/')[-1])


def merge(number):
    pr = api(f'pulls/{number}')
    sha = run('git', 'rev-parse', 'HEAD')
    branch = run('git', 'branch', '--show-current')
    if (pr['base']['ref'] != 'main' or pr['head']['repo']['full_name'] != REPO
            or pr['head']['sha'] != sha or pr['head']['ref'] != branch or pr['draft']):
        raise SystemExit('Only the current local branch and matching PR may ship.')
    check_run(sha, 'pull_request', branch)
    require_main(run('git', 'rev-parse', 'main'))
    run('gh', 'pr', 'merge', str(number), '--repo', REPO, '--merge', '--match-head-commit', sha)
    result = api(f'pulls/{number}')
    if not result['merged']:
        raise SystemExit('Merge not confirmed.')
    commit = result['merge_commit_sha']
    run('git', 'fetch', 'origin', 'main')
    if run('git', 'rev-parse', 'origin/main') != commit:
        raise SystemExit('Main moved after merge.')
    run('git', 'switch', 'main')
    run('git', 'merge', '--ff-only', commit)
    print(f"Merged {commit}", flush=True)
    return commit


def publish(commit):
    """Observe the cloud deployment without local AWS credentials or a second upload."""
    require_main(commit)
    release_id = check_run(commit, 'push', 'main')
    jobs = api(f'actions/runs/{release_id}/jobs')['jobs']
    if not any(j['name'].endswith('Publish frontend') and j['conclusion'] == 'success' for j in jobs):
        raise SystemExit('No successful frontend deployment found for that run.')
    require_main(commit)
    print(f"GitHub Actions verified the production website for {commit}.")


if __name__ == '__main__':
    if Path.cwd() != ROOT:
        raise SystemExit('Run from the repository root.')
    parser = argparse.ArgumentParser()
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument('--title')
    mode.add_argument('--pr', type=int)
    mode.add_argument('--deploy', help='Wait for the current main SHA and confirm its cloud deployment')
    parser.add_argument('files', nargs='*')
    args = parser.parse_args()
    publish(args.deploy or merge(args.pr or propose(args.title, args.files)))
