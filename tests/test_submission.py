import hashlib
import io
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from email.message import Message
from unittest.mock import patch
from urllib.request import Request

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'tools'))
import submission
import catalogue


class TestIssue(unittest.TestCase):
    def setUp(self):
        self.repo = 'example/ntil'
        self.issue = {'title': '[NTIL] n = 2',
                      'body': 'prose\r\n```rle\r\nx = 2, y = 2\r\n2o$2o!\r\n```',
                      'number': 8, 'state': 'open', 'updated_at': '2026-12-13T01:02:03Z',
                      'user': {'login': 'researcher', 'id': 17}}
        self.event = {'action': 'opened', 'repository': {'full_name': self.repo},
                      'sender': {'id': 17}, 'issue': self.issue}

    def submit(self):
        return submission.candidate(self.event, self.repo)

    def test_published_fields(self):
        with patch.object(submission, 'bound', return_value=3), patch.object(submission, 'verify') as check:
            out = self.submit()
            check.assert_called_once()
        self.assertEqual((out['n'], out['k'], out['credit'], out['date']), (2, 4, '@researcher', '2026-12-13'))
        self.assertEqual(out['source'], 'https://github.com/example/ntil/issues/8')
        self.assertNotIn('prose', out['rle'])

    def test_custom_credit_preserves_issue_source(self):
        self.issue['body'] = 'Credit to:   王明 & Zoë Li  \r\n\r\n' + self.issue['body']
        with patch.object(submission, 'bound', return_value=3), patch.object(submission, 'verify') as check:
            out = self.submit()
            check.assert_called_once()
        self.assertEqual(out['credit'], '王明 & Zoë Li')
        self.assertEqual(out['source'], 'https://github.com/example/ntil/issues/8')
        self.assertNotIn('Credit to', out['rle'])

    def test_blank_credit_falls_back_to_submitter(self):
        body = self.issue['body'].replace('x = 2', '#C Credit to: RLE comment\r\nx = 2')
        self.issue['body'] = 'Credit to:    \r\n' + body
        with patch.object(submission, 'bound', return_value=3), patch.object(submission, 'verify'):
            self.assertEqual(self.submit()['credit'], '@researcher')

    def test_reject_ambiguous_or_invalid_credit(self):
        with patch.object(submission, 'bound', return_value=3), patch.object(submission, 'verify'):
            for credit in ('A\nCredit to: B', 'x' * 161, 'A\u202eB'):
                body = 'Credit to: ' + credit + '\n' + self.issue['body']
                with self.subTest(credit=credit), patch.dict(self.issue, body=body), self.assertRaises(ValueError):
                    self.submit()

    def test_attachment_published_fields(self):
        data = b'x = 2, y = 2\n2o$2o!\n'
        url = 'https://github.com/user-attachments/files/123/ntil-2-4.rle.txt'
        self.issue['body'] = ('Credit to: Example team\n\nFile SHA-256 `' +
                              hashlib.sha256(data).hexdigest() + '`\n\n[file](' + url + ')')
        with patch.object(submission, 'download_attachment', return_value=data) as download, \
             patch.object(submission, 'bound', return_value=3), patch.object(submission, 'verify') as check:
            out = self.submit()
            download.assert_called_once_with(url)
            check.assert_called_once()
        self.assertEqual((out['n'], out['k'], out['credit']), (2, 4, 'Example team'))
        self.assertEqual(out['source'], 'https://github.com/example/ntil/issues/8')

    def test_attachment_rejects_arbitrary_or_ambiguous_input(self):
        valid = '[file](https://github.com/user-attachments/files/123/ntil.txt)'
        invalid = [
            '[file](https://example.com/ntil.txt)',
            '[file](https://github.com.evil.com/user-attachments/files/123/ntil.txt)',
            '[file](https://github.com/user-attachments/files/123/ntil.zip)',
            '[file](https://github.com/user-attachments/files/123/../ntil.txt)',
            valid + '\n' + valid,
            valid + '\n' + self.issue['body'],
            valid + '\nFile SHA-256 invalid',
        ]
        for body in invalid:
            with self.subTest(body=body), patch.dict(self.issue, body=body), \
                    patch.object(submission, 'download_attachment') as download, self.assertRaises(ValueError):
                self.submit()
            download.assert_not_called()

    def test_attachment_rejects_wrong_checksum(self):
        self.issue['body'] = ('[file](https://github.com/user-attachments/files/123/ntil.txt)\n'
                              'File SHA-256 ' + '0' * 64)
        with patch.object(submission, 'download_attachment', return_value=b'x = 2, y = 2\n2o$2o!\n'), \
             patch.object(submission, 'verify') as check, self.assertRaises(ValueError):
            self.submit()
        check.assert_not_called()

    def test_attachment_rejects_untrusted_redirects(self):
        handler = submission.AttachmentRedirect()
        req = Request('https://github.com/user-attachments/files/123/ntil.txt')
        for url in ('http://objects.githubusercontent.com/github-production-repository-file-abc/1/2',
                    'https://objects.githubusercontent.com.evil.com/github-production-repository-file-abc/1/2',
                    'https://objects.githubusercontent.com:443/github-production-repository-file-abc/1/2',
                    'https://objects.githubusercontent.com/other-file/1/2',
                    'https://localhost/ntil.txt'):
            with self.subTest(url=url), self.assertRaises(ValueError):
                handler.redirect_request(req, None, 302, 'Found', {}, url)
        good = 'https://objects.githubusercontent.com/github-production-repository-file-abc/1/2?sig=example'
        self.assertEqual(handler.redirect_request(req, None, 302, 'Found', {}, good).full_url, good)

    def test_attachment_download_limits(self):
        class Response(io.BytesIO):
            def __init__(self, data, mime, size=None, encoding=None):
                super().__init__(data)
                self.headers = Message()
                self.headers['Content-Type'] = mime
                if size is not None:
                    self.headers['Content-Length'] = str(size)
                if encoding is not None:
                    self.headers['Content-Encoding'] = encoding
        url = 'https://github.com/user-attachments/files/123/ntil.txt'
        for response in (Response(b'abc', 'text/html'),
                         Response(b'abc', 'text/plain', 9),
                         Response(b'abc', 'text/plain', 4),
                         Response(b'abc', 'text/plain', encoding='gzip'),
                         Response(b'abcdefghi', 'text/plain')):
            with self.subTest(response=response), patch.object(submission, 'MAX_ATTACHMENT_BYTES', 8), \
                    patch.object(submission, 'build_opener') as opener, self.assertRaises(ValueError):
                opener.return_value.open.return_value = response
                submission.download_attachment(url)
        with patch.object(submission, 'build_opener') as opener:
            opener.return_value.open.return_value = Response(b'abc', 'text/plain', 3)
            self.assertEqual(submission.download_attachment(url), b'abc')
        with patch.object(submission, 'build_opener') as opener, self.assertRaises(ValueError):
            submission.download_attachment('https://evil.com/ntil.txt')
        opener.assert_not_called()

    def test_large_attachment_reaches_geometry_check_up_to_twice_plot_limit(self):
        self.issue['title'] = '[NTIL] n = 131072'
        self.issue['body'] = '[grid](https://github.com/user-attachments/files/123/large.txt)'
        # A deliberately collinear board must reach verification, never publication.
        data = b'x = 131072, y = 131072\n' + b'2o$'*131071 + b'2o!'
        with patch.object(submission, 'download_attachment', return_value=data), \
                patch.object(submission, 'bound', return_value=196602), \
                patch.object(submission, 'verify', return_value=False) as check:
            with self.assertRaisesRegex(ValueError, 'Verification failed'):
                self.submit()
            check.assert_called_once()
            self.assertEqual(len(check.call_args.args[1]), 262144)
            self.issue['title'] = '[NTIL] n = 131073'
            with patch.object(submission, 'parse_rle', return_value=(131073, range(262145))), \
                    self.assertRaisesRegex(ValueError, 'automatic verification limit'):
                self.submit()
            check.assert_called_once()

    def test_tie(self):
        with patch.object(submission, 'bound', return_value=4), patch.object(submission, 'verify') as check:
            self.assertIsNone(self.submit())
            check.assert_not_called()

    def test_failed_verification(self):
        with patch.object(submission, 'bound', return_value=3), patch.object(submission, 'verify', return_value=False):
            with self.assertRaises(ValueError):
                self.submit()

    def test_invalid_events(self):
        for key, val in [('title', '[NTIL] n = 3'), ('body', self.issue['body'] * 2),
                         ('pull_request', {}), ('state', 'closed'),
                         ('body', 'x' * 65537), ('title', '[NTIL] n = 2; exit 0')]:
            with self.subTest(key=key), patch.dict(self.issue, {key: val}):
                with self.assertRaises(ValueError):
                    self.submit()
        self.event['sender']['id'] = 18
        with self.assertRaises(ValueError):
            self.submit()

    @unittest.skipUnless(Path('verify').is_file(), 'Build verifier first')
    def test_batch_to_published_catalogue_and_replay(self):
        # Strongest valid entry wins, independent of order. A bogus entry
        # must not crowd out the real one or leak into the workflow summary.
        self.issue.update(title='[NTIL] bulk', body="""Credit to: Test team
```rle
#C one shared credit
x=4,y=4
obo$bobo$bobo$obo!
x=3,y=3
o$o$o!
x=3,y=3
2o$obo!
x=3,y=3
2o$obo$b2o!

x=3,y=3
2o$obo$b2o!
x=5,y=5
::warning::untrusted!
x=5,y=5
obo$bobo$bobo$obo!
```""")
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            records, event, summary = root/'records.json', root/'event.json', root/'report'
            records.write_text('[]')
            event.write_text(json.dumps(self.event))
            env = dict(GITHUB_EVENT_NAME='issues', GITHUB_REPOSITORY=self.repo,
                       GITHUB_EVENT_PATH=str(event), GITHUB_STEP_SUMMARY=str(summary))
            with patch.dict(os.environ, env), patch.object(catalogue, 'PATH', records), \
                    patch.object(submission, 'RECORDS', records), \
                    patch.object(submission, 'write_records', wraps=catalogue.write_records) as write:
                submission.main()
                report = summary.read_text()
                self.assertIn('2 of 7 accepted', report)
                self.assertIn('Collinear points', report)
                self.assertIn('Invalid RLE', report)
                self.assertNotIn('untrusted', report)
                self.assertEqual(report.count('Duplicate or superseded'), 2)
                self.assertIn('| 7 | 5 | 8 | No improvement', report)
                catalogue.build(root)
                published = json.loads((root/'catalogue.json').read_text())['records']
                self.assertEqual([(r['n'], r['k']) for r in published], [(3, 6), (4, 8)])
                for r in published:
                    self.assertEqual(r['credit'], 'Test team')
                    self.assertEqual(r['source'], 'https://github.com/example/ntil/issues/8')
                    self.assertTrue((root/'boards'/f"{r['n']}.rle").is_file())
                submission.main()
                self.assertIn('0 of 7 accepted', summary.read_text())
                write.assert_called_once()

    def test_batch_attachment_uses_current_bounds_once(self):
        self.issue.update(title='[NTIL] bulk',
                          body='[file](https://github.com/user-attachments/files/123/bulk.rle.txt)')
        data = b'\xef\xbb\xbf#C test\r\nx=2, y=2\r\n2o$2o!\r\n X = 6, Y = 6\r\n2o$obo$b2o!'
        with patch.object(submission, 'download_attachment', return_value=data), \
                patch.object(submission, 'bounds', return_value=[[2,4,3,0]]) as lookup, \
                patch.object(submission, 'verify', return_value=True) as check:
            size, text, meta = submission.submission(self.event, self.repo)
            self.assertIsNone(size)
            self.assertEqual(meta['credit'], '@researcher')
            accepted, report = submission.bulk(text, meta)
            self.assertEqual(accepted, [])  # existing crop and HJSW, respectively
            self.assertEqual(report.count('No improvement'), 2)
            lookup.assert_called_once()
            self.assertEqual(check.call_count, 2)
        self.event['sender']['id'] = 18
        with patch.object(submission, 'download_attachment') as download, self.assertRaises(ValueError):
            submission.submission(self.event, self.repo)
        download.assert_not_called()

    def test_batch_limits_and_checker_failure(self):
        board = 'x=2,y=2\n2o$2o!\n'
        with patch.object(submission, 'verify') as check:
            for text in (board, 'prose\n' + board * 2, board * 257):
                with self.assertRaises(ValueError):
                    submission.bulk(text, {})
            with patch.object(submission, 'MAX_AUTOMATIC_POINTS', 7), self.assertRaises(ValueError):
                submission.bulk(board * 2, {})
            check.assert_not_called()
            for code in (1, -9):
                check.side_effect = [True, subprocess.CalledProcessError(code, 'verify')]
                with self.assertRaises(subprocess.CalledProcessError):
                    submission.bulk(board * 2, {})


if __name__ == '__main__':
    unittest.main()
