## Nash web releases

For a completed frontend change requested by the owner, review the diff for personal data, run frontend lint, tests and build, then run `.venv/bin/python ops/ship.py --title "Describe the update" -- frontend/path/to/changed-file ...` on the release Mac. Pass each reviewed web source path explicitly. This commits and pushes a feature branch, opens a PR, waits for Nash checks, merges the verified revision and publishes the tested main artifact. Confirm verification before reporting deployment. Follow current user instructions and permissions.

The repository is public. Exclude local runtime changes, unrelated edits, credentials, receipts, identifiable fixtures, databases, test screenshots and other personal files. Keep backend deployment separate. Stop on failed checks, merge conflicts or a changed main revision. See ops/README.md for recovery.
