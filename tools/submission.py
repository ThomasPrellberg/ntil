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

from catalogue import (LIMIT, PLOT_LIMIT, PointLimitExceeded, bound, bounds,
                       encode_rle, parse_rle, sources, verify, write_records)

RECORDS = Path('data/records.json')

# Match the plain-text attachment link GitHub inserts into an issue. Do not
# accept arbitrary external URLs, raw GitHub paths, or credentials in URLs.
ATTACHMENT = re.compile(
    r'^\[[^\[\]\n]+\]\((https://github\.com/user-attachments/files/[0-9]+/'
    r'[A-Za-z0-9_.-]+\.txt)\)[ \t]*$', re.M)
DIGEST = re.compile(r'^File SHA-256[ \t]+`?([a-fA-F0-9]{64})`?[ \t]*$', re.M | re.I)
MAX_ATTACHMENT_BYTES = 8_000_000
MAX_AUTOMATIC_POINTS = 2 * PLOT_LIMIT
MAX_BOARDS = 256
BULK_TITLE = '[NTIL] bulk'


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


def submission(event, repo):
    issue = event['issue']
    if (event.get('action') not in ('opened', 'edited')
            or 'pull_request' in issue or issue.get('state') != 'open'
            or event['repository']['full_name'] != repo
            or event['sender']['id'] != issue['user']['id']):
        raise ValueError('Unexpected event or author')
    title = re.fullmatch(r'\[NTIL\]\s*n\s*=\s*([1-9][0-9]{0,6})', issue['title'].strip())
    if issue['title'].strip() != BULK_TITLE and (not title or int(title[1]) > LIMIT):
        raise ValueError('Expected [NTIL] n = N or [NTIL] bulk')
    body = (issue.get('body') or '').replace('\r\n', '\n')
    if len(body.encode('utf-8')) > 65536:
        raise ValueError('Issue too long')
    user = issue['user']['login']
    number = issue['number']
    if (not re.fullmatch(r'[a-zA-Z0-9][a-zA-Z0-9-]{0,38}', user)
            or type(number) is not int or number <= 0):
        raise ValueError('Invalid submission metadata')
    submitted = date.fromisoformat(issue['updated_at'][:10]).isoformat()
    # Source always comes from the issue itself, not an attachment link.
    preamble, rle = submission_rle(body)
    metadata = dict(credit=display_credit(preamble, user),
                    source=f'https://github.com/{repo}/issues/{number}',
                    method='Community submission', date=submitted)
    return int(title[1]) if title else None, rle, metadata


def single(size, rle, metadata):
    n, points = parse_rle(rle)
    if n != size or not 1 <= len(points) <= min(n*n, 2*n, MAX_AUTOMATIC_POINTS):
        raise ValueError('Inconsistent size or automatic verification limit')
    if len(points) <= bound(n):
        return None
    if verify(n, points) is False:
        raise ValueError('Verification failed')
    return dict(n=n, k=len(points), rle=encode_rle(n, points), **metadata)


def candidate(event, repo):
    return single(*submission(event, repo))


def parse_batch(text):
    text = text.removeprefix('\ufeff').replace('\r\n', '\n').replace('\r', '\n')
    starts = []
    for match in re.finditer(r'^[^\S\r\n]*x[^\S\r\n]*=', text, re.I | re.M):
        starts.append(match.start())
        if len(starts) > MAX_BOARDS:
            raise ValueError('Too many boards')
    if len(starts) < 2 or any(line.strip() and not line.lstrip().startswith('#')
                              for line in text[:starts[0]].splitlines()):
        raise ValueError('Expected two or more complete RLEs')
    remaining = MAX_AUTOMATIC_POINTS
    boards = []
    for start, end in zip(starts, starts[1:] + [len(text)]):
        try:
            n, points = parse_rle(text[start:end], point_budget=remaining)
        except PointLimitExceeded:
            raise
        except ValueError:
            boards.append(None)
            continue
        remaining -= len(points)
        boards.append((n, points))
    return boards


def bulk(rle, metadata):
    boards = parse_batch(rle)
    outcomes = ['Invalid RLE'] * len(boards)
    best = {}
    for i, board in enumerate(boards):
        if board is None:
            continue
        n, points = board
        try:
            valid = verify(n, points, capture_error=True)
        except subprocess.CalledProcessError as error:
            # Only a definite geometric rejection is a bad entry. If the
            # checker itself failed, never publish a partially checked batch.
            if error.returncode != 1 or not (error.stderr or '').startswith('FAIL frame 1: collinear:'):
                raise
            valid = False
        if not valid:
            outcomes[i] = 'Collinear points'
            continue
        outcomes[i] = 'Duplicate or superseded in batch'
        if n not in best or len(points) > len(boards[best[n]][1]):
            best[n] = i

    # One catalogue scan per submission, including crops of archived boards.
    # Process in increasing n: padding of earlier improvements counts too.
    accepted = []
    lookup = bounds(sources()) if best else []
    padded = 0
    for n, i in sorted(best.items()):
        points = boards[i][1]
        if len(points) <= max(padded, bound(n, lookup)):
            outcomes[i] = 'No improvement'
            continue
        accepted.append(dict(n=n, k=len(points), rle=encode_rle(n, points), **metadata))
        padded = len(points)
        outcomes[i] = 'Accepted'

    # Only integers and fixed labels are safe in workflow output.
    lines = [f'### Bulk RLE: {len(accepted)} of {len(boards)} accepted', '',
             '| Entry | n | Points | Result |', '| ---: | ---: | ---: | :--- |']
    for i, (board, status) in enumerate(zip(boards, outcomes), 1):
        n, points = board or ('—', None)
        lines.append(f'| {i} | {n} | {len(points) if points else "—"} | {status} |')
    return accepted, '\n'.join(lines) + '\n'


def main():
    if os.environ['GITHUB_EVENT_NAME'] != 'issues':
        raise SystemExit('Only GitHub issue events are supported')
    event = json.loads(Path(os.environ['GITHUB_EVENT_PATH']).read_text(encoding='utf-8'))
    try:
        size, rle, metadata = submission(event, os.environ['GITHUB_REPOSITORY'])
        if size is None:
            additions, report = bulk(rle, metadata)
            print(report)
            if 'GITHUB_STEP_SUMMARY' in os.environ:
                # On a push retry report only the decision on the new base.
                Path(os.environ['GITHUB_STEP_SUMMARY']).write_text(report, encoding='utf-8')
        else:
            record = single(size, rle, metadata)
            additions = [record] if record else []
    except (ValueError, TypeError, KeyError, OSError, URLError, subprocess.CalledProcessError):
        # Never echo arbitrary input to workflow commands or the step summary.
        raise SystemExit('Invalid submission. Check the title, credit, RLE or attachment, and geometry.')
    if not additions:
        print('No improvement over the existing bound. No changes.')
        return
    records = json.loads(RECORDS.read_text(encoding='utf-8'))
    write_records(records + additions)
    for record in additions:
        print(f"Verified {record['k']} points at n = {record['n']}.")


if __name__ == '__main__':
    main()
