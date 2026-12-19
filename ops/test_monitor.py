import datetime as dt
import unittest
from unittest.mock import Mock, patch

import monitor
import release


class Checks(unittest.TestCase):
    def test_metrics(self):
        session = Mock()
        cw = session.client.return_value
        env = dict(URL='test', SWEEP='a', SYNC='b', API='c')
        now = dt.datetime(2026, 1, 1, 0, 3, tzinfo=dt.timezone.utc)
        with patch.object(monitor, 'healthy', return_value=False) as health, \
             patch.object(monitor, 'database', side_effect=Exception('private')), \
             patch.object(cw, 'get_metric_statistics') as query:
            query.side_effect = lambda **kw: {'Datapoints': [] if kw['Namespace'] ==
                                               'AWS/Events' else [{'Sum': 1}]}
            self.assertEqual(monitor.signals(session, env, now), set(monitor.LABELS)-{'telemetry'})
            health.return_value = True
            monitor.database.side_effect = None
            query.side_effect = lambda **kw: {'Datapoints': [{'Sum': 1}] if kw['Namespace'] ==
                                               'AWS/Events' else []}
            self.assertFalse(monitor.signals(session, env, now))

    def test_transition_and_retry(self):
        session = Mock()
        ssm = session.client.return_value
        ssm.get_parameter.return_value = {'Parameter': {'Value': '[]'}}
        with patch.object(monitor, 'signals', return_value={'API', 'private'}) as signals, \
             patch.object(monitor, 'post', side_effect=ValueError()) as post:
            with self.assertRaises(ValueError):
                monitor.run(session, 'poll')
            ssm.put_parameter.assert_not_called()
            post.side_effect = None
            monitor.run(session, 'poll')
            post.assert_called_with(ssm, 'Nash · failure · API')
            ssm.get_parameter.return_value = {'Parameter': {'Value': '["API"]'}}
            monitor.run(session, 'poll')
            self.assertEqual(post.call_count, 2)
            signals.return_value = set()
            monitor.run(session, 'poll')
            post.assert_called_with(ssm, 'Nash · recovery · API')

    def test_release_gate(self):
        notify = Mock()
        for results in ([ValueError()], [None, ValueError()]):
            with self.assertRaises(ValueError):
                release.release(Mock(side_effect=results), notify, [])
        notify.assert_not_called()
        release.release(Mock(), notify, ['--frontend'])
        notify.assert_called_once()
