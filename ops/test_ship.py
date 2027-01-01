import unittest
from unittest.mock import patch

from ops import ship


class WebRelease(unittest.TestCase):
    def test_explicit_web_sources(self):
        ship.validate(['frontend/src/App.tsx', 'frontend/src/gallery.css'])
        for path in ['.', 'frontend', 'frontend/.env', 'frontend/dist/x.js', 'frontend/../tmp/x.json',
                     'deploy/cloud/outputs.json', 'backend/main.py', 'frontend/src/a.db']:
            with self.assertRaises(SystemExit):
                ship.validate([path])

    def test_ci_gate(self):
        record = dict(head_sha='sha', head_branch='branch', head_repository={'full_name': ship.REPO},
                      status='completed', conclusion='failure', id=5, html_url='CI')
        with patch.object(ship, 'api', return_value={'workflow_runs': [record]}):
            with self.assertRaises(SystemExit):
                ship.check_run('sha', 'pull_request', 'branch')
            record['conclusion'] = 'success'
            self.assertEqual(ship.check_run('sha', 'pull_request', 'branch'), '5')

    def test_stale_deployment_stops(self):
        with patch.object(ship, 'api', return_value={'sha': 'new'}):
            with self.assertRaises(SystemExit):
                ship.publish('old')
