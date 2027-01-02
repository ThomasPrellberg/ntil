"""Lookup immutable verification markers without trusting or downloading files."""
import json
import os
import re
import subprocess


PREFIX = 'ntil-verified-v2-'
EVENTS = {'push', 'issues', 'schedule', 'workflow_dispatch'}


def gh_api(endpoint, **query):
    args = ['gh', 'api', '--method', 'GET', endpoint]
    for key, value in query.items():
        args.extend(['-f', f'{key}={value}'])
    return json.loads(subprocess.check_output(args, timeout=20))


def verified_run(api, repo, repo_id, current_id, key):
    """Return a successful run of this workflow on main, or None.

    A marker is emitted only after geometry verification (or a verified
    parent plus the newly verified submission). Its name binds the exact
    Git input blobs. Reject other workflows, branches, forks, unfinished
    runs, expired artifacts and the current run. Never extract artifacts.
    """
    if not re.fullmatch(r'[0-9a-f]{64}', key):
        raise ValueError('Invalid verification key')
    base = f'repos/{repo}/actions'
    current = api(f'{base}/runs/{current_id}')
    workflow_id = current['workflow_id']
    name = PREFIX + key
    artifacts = api(f'{base}/artifacts', name=name, per_page=100)['artifacts']
    for artifact in artifacts:
        origin = artifact.get('workflow_run') or {}
        run_id = origin.get('id')
        if (artifact.get('name') != name or artifact.get('expired') is not False
                or type(run_id) is not int or run_id == current_id
                or origin.get('repository_id') != repo_id
                or origin.get('head_repository_id') != repo_id
                or origin.get('head_branch') != 'main'):
            continue
        run = api(f'{base}/runs/{run_id}')
        if (run.get('id') == run_id and run.get('workflow_id') == workflow_id
                and run.get('status') == 'completed' and run.get('conclusion') == 'success'
                and run.get('head_branch') == 'main' and run.get('event') in EVENTS
                and (run.get('repository') or {}).get('id') == repo_id
                and (run.get('head_repository') or {}).get('id') == repo_id):
            return run_id
    return None


def main():
    try:
        run_id = verified_run(gh_api, os.environ['GITHUB_REPOSITORY'],
                              int(os.environ['GITHUB_REPOSITORY_ID']),
                              int(os.environ['GITHUB_RUN_ID']), os.environ['VERIFIED_KEY'])
    except (ValueError, TypeError, KeyError, OSError, AttributeError, subprocess.SubprocessError):
        print('Verification marker lookup unavailable; checking previous records.')
        run_id = None
    if run_id is None:
        print('No successful verification marker; checking previous records.')
    else:
        print(f'Found successful verification marker from run {run_id}.')
    with open(os.environ['GITHUB_OUTPUT'], 'a', encoding='utf-8') as output:
        output.write(f"hit={'true' if run_id is not None else 'false'}\n")


if __name__ == '__main__':
    main()
