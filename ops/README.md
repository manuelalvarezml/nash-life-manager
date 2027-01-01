# Nash operations

## CI and release

Pull requests and pushes to main compile Python, exercise SQLite schema migration
and persistence in a temporary directory, test incident transitions and release
gating, and build the locked frontend. Run locally with Python 3.12, aiosqlite
and Node 24. Use `python -m unittest discover -s ops` and, inside frontend,
`npm ci --ignore-scripts && npm run build`. CI stores a web artifact for seven days after successful main builds.
Reproduce failures locally with synthetic fixtures. Keep private records, local
configuration, receipts, model prompts and real test captures out of Git.
The public tree lacks the Mac cloud runtime and its full test suite. Run the
private release checks on the Mac as before.

The separate workflow_run reporter reads run metadata only, compares the same
event, branch and source repository and posts changes to private #nash using
NASH_SLACK. No PR checkout or artifacts in the reporter. No AWS access in CI.
To drill, dispatch checks.yml on main with simulate_failure=true, wait for
report.yml, then dispatch with false. Dispatch history is separate from push/PR.

### Automated web releases

From the root on the release Mac, use the project virtual environment with
boto3 and a signed-in GitHub CLI. Supply only reviewed source paths.

```sh
.venv/bin/python ops/ship.py --title "Adjust gallery spacing" -- frontend/src/gallery.css
```

The command checks main, commits the named paths on a new branch, pushes it,
opens a PR and waits for the matching Nash checks. It merges the tested head,
fast-forwards main, waits for the main build and downloads that exact artifact.
The private web-only publisher and read-only verifier run from an isolated
directory. No AWS secrets or private runtime are needed on the public runner.
The Mac must stay online. Unstaged edits and ordinary PRs outside this command
are never automatically published. After an interrupted PR, resume from its
branch with `--pr NUMBER`. After merge, use `--deploy MAIN_SHA` only if the site
has not already published. A failed verification is not a reason to upload twice.

### Private runtime releases

Deploy the backend manually through Codex on the release Mac. Follow the existing
deploy/cloud runbook for QA, packaging and approvals. At the publish step use
`python ops/release.py publish --frontend` (or the existing publisher flags).
This runs the existing publisher and read-only verifier with the same Python,
then asks nash-ops to announce success. Direct publisher calls bypass alerts.
If verification or notification fails, inspect the release before retrying.
Never republish just to retry a notification. Never use optimized Python
because the private scripts use assertions. No app deployment occurs on merge.

## Monitoring

Run from the release root with boto3, the manueldev profile and the private
deploy/cloud outputs. Store the Nash Alerts incoming webhook for private #nash
in standard SecureString /nash/ops/slack and in the repository secret above.
Rotate both together using secret inputs. Never log a URL or reuse another app.
Run `python ops/install.py` to create/update the independent nash-ops stack
in us-east-2. Re-run after resource replacements or schedule changes.
Use `python ops/release.py --inspect` for a read-only list of failing categories
and `python ops/release.py --drill` for labeled synthetic failure/recovery
messages without changing incident state. Unit tests simulate failed checks,
Slack rejection, deduplication and release failures without calling providers.

Every 15 minutes EventBridge invokes a dedicated Lambda. It checks the site,
health contract, a restricted synthetic DynamoDB key, restricted empty S3
prefix and in-memory SQLite. No tenant snapshot is opened. CloudWatch covers
API Gateway 5xx, Lambda errors and throttles, and two shared Nash-only counters
from fixed JSON event names for AI/voice errors and handled job failures.
The monitor cannot read raw logs. Failures clear after a clean 30-minute
window. Recovery means no recent signal, not proof a model request succeeded.
No paid AI calls. Silent fallbacks and stalled jobs without emitted errors can
escape detection. Check provider status and worker metrics locally if needed.

Check successful EventBridge delivery for the minute sweep within 10 minutes
and the latest sync slot at 02/11/17/23 UTC with 10 minutes grace. Delivery
does not guarantee completion. The Mac-only handler patch in scheduled.patch
adds a worker failure marker for unsuccessful sync returns on the next manual
release. Apply once with git apply on a fresh private runtime if missing.
Inspect Lambda Errors and timer Invocations if monitoring itself goes quiet.
Only changed categories are posted. State in /nash/ops/state advances after
Slack accepts. A failure between delivery and persistence may duplicate an alert.

Monthly estimate at low traffic is about 2,976 polls, 32,736 metric reads
and two custom metrics. At $0.30 per metric and $0.01 per thousand reads,
about $0.93 before free allowances plus small compute, storage and request
charges. Check regional pricing and billing after rollout. This is not a cap.
To pause disable only the nash-ops timer. To remove delete only nash-ops,
then separately retire its webhook, secret and parameters. Leave nash-prod intact.
