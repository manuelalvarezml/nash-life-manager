from pathlib import Path
import tempfile
import unittest
from unittest.mock import MagicMock, patch

from ops import deploy_web as web


class CloudRelease(unittest.TestCase):
    def setUp(self):
        self.env = dict(WEB_PLAN='plan', WEB_BUCKET='site', DISTRIBUTION='cdn',
                        GITHUB_RUN_ID='4', GITHUB_RUN_ATTEMPT='2')
        self.files = {'index.html': b'page', 'favicon.svg': b'logo', 'assets/app.js': b'app'}
        self.session = MagicMock()
        self.client = self.session.client.return_value
        self.plan = {'status': 'ACTIVE', 'planTier': 'FREE'}
        self.client.get_subscription.return_value = {'subscription': self.plan}

    def test_only_allow_static_site(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            (root / 'index.html').write_text('page')
            with self.assertRaises(ValueError):
                web.website(root)
            (root / 'assets').mkdir()
            (root / 'assets/app.js').write_text('app')
            self.assertEqual(web.website(root)['assets/app.js'], b'app')
            (root / 'assets/link').symlink_to(root / 'index.html')
            with self.assertRaises(ValueError):
                web.website(root)
            (root / 'assets/link').unlink()
            (root / 'config.json').write_text('{}')
            with self.assertRaises(ValueError):
                web.website(root)

    def test_plan_required_before_writes(self):
        self.plan['planTier'] = 'PAID'
        with self.assertRaises(RuntimeError):
            web.publish(self.files, self.session, self.env)
        self.client.put_object.assert_not_called()

    @patch.object(web, 'require_current_main')
    def test_index_last_and_wait_for_invalidation(self, current):
        web.publish(self.files, self.session, self.env)
        writes = [c.kwargs for c in self.client.put_object.call_args_list]
        self.assertEqual([w['Key'] for w in writes], ['assets/app.js', 'favicon.svg', 'index.html'])
        self.assertIn('immutable', writes[0]['CacheControl'])
        self.assertEqual(writes[-1]['CacheControl'], 'no-cache')
        self.assertEqual(current.call_count, 2)
        self.client.get_waiter.return_value.wait.assert_called_once()

    @patch.object(web, 'require_current_main', side_effect=[None, RuntimeError('stale')])
    def test_newer_main_blocks_index(self, current):
        with self.assertRaises(RuntimeError):
            web.publish(self.files, self.session, self.env)
        self.assertNotIn('index.html', [c.kwargs['Key'] for c in self.client.put_object.call_args_list])
        self.client.create_invalidation.assert_not_called()

    @patch.object(web.time, 'sleep')
    @patch.object(web, 'urlopen')
    def test_check_live_bytes(self, read, sleep):
        response = read.return_value.__enter__.return_value
        response.status = 200
        response.read.side_effect = [b'page', b'logo', b'app']
        web.verify(self.files, 'https://example.test')
        self.assertEqual(read.call_args_list[0].args[0], 'https://example.test/')
        response.read.side_effect = None
        response.read.return_value = b'old'
        with self.assertRaises(RuntimeError):
            web.verify(self.files, 'https://example.test')
