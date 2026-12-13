"""Process an issue event without treating its contents as code or markup."""
import json
import os
from datetime import date
from pathlib import Path
import re
import subprocess

from catalogue import parse_rle, encode_rle, bound, verify, write_records

RECORDS = Path('data/records.json')


def candidate(event, repo):
    issue = event['issue']
    if (event.get('action') not in ('opened', 'edited')
            or 'pull_request' in issue or issue.get('state') != 'open'
            or event['repository']['full_name'] != repo
            or event['sender']['id'] != issue['user']['id']):
        raise ValueError('Unexpected event or author')
    title = re.fullmatch(r'\[NTIL\]\s*n\s*=\s*([1-9][0-9]{0,6})', issue['title'].strip())
    if not title or int(title[1]) > 1_000_000:
        raise ValueError('Expected [NTIL] n = N')
    body = (issue.get('body') or '').replace('\r\n', '\n')
    if len(body.encode('utf-8')) > 65536:
        raise ValueError('Issue too long')
    # One fenced block, no user-supplied attribution or links.
    parts = body.split('```')
    if len(parts) != 3 or not parts[1].startswith('rle\n'):
        raise ValueError('Expected one fenced rle block')
    n, points = parse_rle(parts[1][4:].strip())
    if n != int(title[1]) or not 1 <= len(points) <= min(n*n, 2*n):
        raise ValueError('Inconsistent size')
    user = issue['user']['login']
    number = issue['number']
    if (not re.fullmatch(r'[a-zA-Z0-9][a-zA-Z0-9-]{0,38}', user)
            or type(number) is not int or number <= 0):
        raise ValueError('Invalid submission metadata')
    submitted = date.fromisoformat(issue['updated_at'][:10]).isoformat()
    if len(points) <= bound(n):
        return None
    if verify(n, points) is False:
        raise ValueError('Verification failed')
    return dict(n=n, k=len(points), credit='@'+user,
                source=f'https://github.com/{repo}/issues/{number}',
                method='Community submission', date=submitted,
                rle=encode_rle(n, points))


def main():
    if os.environ['GITHUB_EVENT_NAME'] != 'issues':
        raise SystemExit('Only GitHub issue events are supported')
    event = json.loads(Path(os.environ['GITHUB_EVENT_PATH']).read_text(encoding='utf-8'))
    try:
        record = candidate(event, os.environ['GITHUB_REPOSITORY'])
    except (ValueError, TypeError, KeyError, subprocess.CalledProcessError):
        # Never echo arbitrary input to workflow commands or the step summary.
        raise SystemExit('Invalid event or certificate. Check the issue title, RLE and geometry.')
    if record is None:
        print('No improvement over the existing bound. No changes.')
        return
    records = json.loads(RECORDS.read_text(encoding='utf-8'))
    records.append(record)
    write_records(records)
    print(f"Verified {record['k']} points at n = {record['n']}.")


if __name__ == '__main__':
    main()
