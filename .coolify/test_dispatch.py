import hashlib
import hmac
import json
import unittest

from dispatch import make_delivery, select_deployment


class DispatchTests(unittest.TestCase):
    def test_signs_bytes_of_the_exact_checked_revision(self):
        sha = '0a' * 20
        secret = 'synthetic secret'
        body, headers = make_delivery('refs/heads/main', sha, secret)
        self.assertEqual(json.loads(body)['after'], sha)
        self.assertEqual(json.loads(body)['repository']['full_name'], 'rjborba/zezinho')
        self.assertEqual(headers['X-Hub-Signature-256'], 'sha256=' + hmac.new(secret.encode(), body, hashlib.sha256).hexdigest())

    def test_rejects_invalid_ref_and_revision(self):
        with self.assertRaises(ValueError):
            make_delivery('refs/pull/1/merge', 'a' * 40, 'test')
        with self.assertRaises(ValueError):
            make_delivery('refs/heads/main', 'HEAD', 'test')

    def test_accepts_only_a_queued_deployment_with_the_expected_target(self):
        data = [{'status': 'success', 'application_uuid': 'testapp', 'deployment_uuid': 'queued'}]
        self.assertEqual(select_deployment(data, 'testapp'), 'queued')
        for response in [data, [{'status': 'failed', 'message': 'No matching application or invalid signature.'}], 'pong']:
            with self.assertRaises(ValueError):
                select_deployment(response, 'otherapp')


if __name__ == '__main__':
    unittest.main()
