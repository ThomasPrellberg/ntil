import sys
from pathlib import Path
import unittest
from unittest.mock import Mock, patch
import tempfile
import os
import subprocess

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'tools'))
import verification_marker as m


class VerificationMarkerTests(unittest.TestCase):
    def setUp(self):
        self.repo = 'owner/repo'
        self.key = 'a' * 64
        self.artifact = dict(name=m.PREFIX + self.key, expired=False,
                             workflow_run=dict(id=9, repository_id=3, head_repository_id=3,
                                               head_branch='main'))
        self.run = dict(id=9, workflow_id=40, status='completed', conclusion='success',
                        head_branch='main', event='issues',
                        repository={'id': 3}, head_repository={'id': 3})

    def verify(self, artifacts=None, run=None):
        api = Mock(side_effect=[dict(workflow_id=40),
                                dict(artifacts=[self.artifact] if artifacts is None else artifacts),
                                self.run if run is None else run])
        result = m.verified_run(api, self.repo, 3, 10, self.key)
        self.assertEqual(api.call_args_list[1].kwargs,
                         dict(name=m.PREFIX+self.key, per_page=100))
        return result

    def test_successful_marker(self):
        self.assertEqual(self.verify(), 9)

    def test_missing_or_expired_marker(self):
        self.assertIsNone(self.verify([]))
        self.assertIsNone(self.verify([dict(self.artifact, expired=True)]))
        self.assertIsNone(self.verify([dict(self.artifact, name=m.PREFIX + 'b'*64)]))

    def test_untrusted_artifact_origin(self):
        for change in [dict(id=10), dict(repository_id=4), dict(head_repository_id=4),
                       dict(head_branch='fork')]:
            with self.subTest(change):
                self.assertIsNone(self.verify([dict(self.artifact, workflow_run=dict(
                    self.artifact['workflow_run'], **change))]))

    def test_wrong_run_provenance(self):
        for change in [dict(workflow_id=41), dict(status='in_progress'), dict(conclusion='failure'),
                       dict(event='pull_request'), dict(head_branch='dev'),
                       dict(head_repository={'id': 4}), dict(repository={'id': 4})]:
            with self.subTest(change):
                self.assertIsNone(self.verify(run=dict(self.run, **change)))

    def test_api_error_falls_back(self):
        with tempfile.TemporaryDirectory() as tmp:
            output = Path(tmp) / 'output'
            env = dict(GITHUB_REPOSITORY=self.repo, GITHUB_REPOSITORY_ID='3',
                       GITHUB_RUN_ID='10', VERIFIED_KEY=self.key, GITHUB_OUTPUT=str(output))
            with patch.dict(os.environ, env), patch.object(m, 'gh_api',
                                                            side_effect=subprocess.TimeoutExpired('gh', 20)):
                m.main()
            self.assertEqual(output.read_text(), 'hit=false\n')
