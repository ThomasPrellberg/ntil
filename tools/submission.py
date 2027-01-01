"""Process an issue event without treating its contents as code or markup."""
import hashlib
import json
import os
from datetime import date
from pathlib import Path
import re
import subprocess
from urllib.error import URLError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

from catalogue import LIMIT, PLOT_LIMIT, parse_rle, encode_rle, bound, verify, write_records

RECORDS = Path('data/records.json')

# Match the plain-text attachment link GitHub inserts into an issue. Do not
# accept arbitrary external URLs, raw GitHub paths, or credentials in URLs.
ATTACHMENT = re.compile(
    r'^\[[^\[\]\n]+\]\((https://github\.com/user-attachments/files/[0-9]+/'
    r'[A-Za-z0-9_.-]+\.txt)\)[ \t]*$', re.M)
DIGEST = re.compile(r'^File SHA-256[ \t]+`?([a-fA-F0-9]{64})`?[ \t]*$', re.M | re.I)
MAX_ATTACHMENT_BYTES = 8_000_000
MAX_AUTOMATIC_POINTS = 2 * PLOT_LIMIT


class AttachmentRedirect(HTTPRedirectHandler):
    """Only GitHub's dedicated repository attachment storage is a valid redirect."""
    max_redirections = 2

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        u = urlsplit(newurl)
        if (u.scheme != 'https' or u.netloc != 'objects.githubusercontent.com'
                or not re.fullmatch(r'/github-production-repository-file-[a-f0-9]+/[0-9]+/[0-9]+', u.path)
                or u.fragment):
            raise ValueError('Unexpected attachment redirect')
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def download_attachment(url):
    # Revalidate at the network boundary, even if a caller bypasses the body parser.
    if not ATTACHMENT.fullmatch(f'[file]({url})'):
        raise ValueError('Expected a GitHub text attachment')
    request = Request(url, headers={'Accept': 'text/plain, application/octet-stream',
                                     'Accept-Encoding': 'identity'})
    with build_opener(AttachmentRedirect()).open(request, timeout=20) as response:
        if response.headers.get_content_type() not in ('text/plain', 'application/octet-stream'):
            raise ValueError('Expected plain-text attachment')
        if response.headers.get('Content-Encoding', 'identity') != 'identity':
            raise ValueError('Unexpected content encoding')
        length = response.headers.get('Content-Length')
        if length is not None and not 0 <= int(length) <= MAX_ATTACHMENT_BYTES:
            raise ValueError('Attachment is too large')
        content = response.read(MAX_ATTACHMENT_BYTES + 1)
        if len(content) > MAX_ATTACHMENT_BYTES:
            raise ValueError('Attachment is too large')
        if length is not None and len(content) != int(length):
            raise ValueError('Incomplete attachment')
        return content


def submission_rle(body):
    parts = body.split('```')
    attachments = ATTACHMENT.findall(body)
    if len(parts) == 3 and parts[1].startswith('rle\n') and not attachments:
        return parts[0], parts[1][4:].strip()
    if len(parts) != 1 or len(attachments) != 1:
        raise ValueError('Expected one fenced rle block or one GitHub .txt attachment')
    # Only the standalone, allowlisted file link is downloaded. Any supplied
    # checksum must be well formed and match the exact bytes.
    claims = re.findall(r'^File SHA-256[^\n]*$', body, re.M | re.I)
    digests = DIGEST.findall(body)
    if claims and (len(claims) != 1 or len(digests) != 1):
        raise ValueError('Invalid attachment checksum')
    data = download_attachment(attachments[0])
    if digests and hashlib.sha256(data).hexdigest() != digests[0].lower():
        raise ValueError('Attachment checksum mismatch')
    return body, data.decode('utf-8')


def display_credit(preamble, user):
    """Only a labelled plain-text line before the RLE can override the handle."""
    lines = re.findall(r'^[ \t]*Credit to:([^\n]*)$', preamble, re.I | re.M)
    if len(lines) > 1:
        raise ValueError('Multiple credit lines')
    name = lines[0].strip() if lines else ''
    if len(name) > 160 or re.search(r'[\x00-\x1f\x7f-\x9f\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]', name):
        raise ValueError('Invalid credit line')
    return name or '@' + user


def candidate(event, repo):
    issue = event['issue']
    if (event.get('action') not in ('opened', 'edited')
            or 'pull_request' in issue or issue.get('state') != 'open'
            or event['repository']['full_name'] != repo
            or event['sender']['id'] != issue['user']['id']):
        raise ValueError('Unexpected event or author')
    title = re.fullmatch(r'\[NTIL\]\s*n\s*=\s*([1-9][0-9]{0,6})', issue['title'].strip())
    if not title or int(title[1]) > LIMIT:
        raise ValueError('Expected [NTIL] n = N')
    body = (issue.get('body') or '').replace('\r\n', '\n')
    if len(body.encode('utf-8')) > 65536:
        raise ValueError('Issue too long')
    # Source always comes from the issue itself, not an attachment link.
    preamble, rle = submission_rle(body)
    n, points = parse_rle(rle)
    if n != int(title[1]) or not 1 <= len(points) <= min(n*n, 2*n, MAX_AUTOMATIC_POINTS):
        raise ValueError('Inconsistent size or automatic verification limit')
    user = issue['user']['login']
    number = issue['number']
    if (not re.fullmatch(r'[a-zA-Z0-9][a-zA-Z0-9-]{0,38}', user)
            or type(number) is not int or number <= 0):
        raise ValueError('Invalid submission metadata')
    submitted = date.fromisoformat(issue['updated_at'][:10]).isoformat()
    credit = display_credit(preamble, user)
    if len(points) <= bound(n):
        return None
    if verify(n, points) is False:
        raise ValueError('Verification failed')
    return dict(n=n, k=len(points), credit=credit,
                source=f'https://github.com/{repo}/issues/{number}',
                method='Community submission', date=submitted,
                rle=encode_rle(n, points))


def main():
    if os.environ['GITHUB_EVENT_NAME'] != 'issues':
        raise SystemExit('Only GitHub issue events are supported')
    event = json.loads(Path(os.environ['GITHUB_EVENT_PATH']).read_text(encoding='utf-8'))
    try:
        record = candidate(event, os.environ['GITHUB_REPOSITORY'])
    except (ValueError, TypeError, KeyError, OSError, URLError, subprocess.CalledProcessError):
        # Never echo arbitrary input to workflow commands or the step summary.
        raise SystemExit('Invalid submission. Check the title, credit, RLE or attachment, and geometry.')
    if record is None:
        print('No improvement over the existing bound. No changes.')
        return
    records = json.loads(RECORDS.read_text(encoding='utf-8'))
    records.append(record)
    write_records(records)
    print(f"Verified {record['k']} points at n = {record['n']}.")


if __name__ == '__main__':
    main()
