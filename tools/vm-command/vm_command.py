import argparse
import json
import os
import sqlite3
import stat
import subprocess
import sys


def inventory(name):
    command = {'tailscale': ['tailscale', 'status', '--json'],
               'gcloud': ['gcloud', 'compute', 'instances', 'list', '--format=json', '--quiet']}[name]
    try:
        p = subprocess.run(command, capture_output=True, text=True, timeout=30, check=True)
        data = json.loads(p.stdout)
        if name == 'tailscale':
            items = [{'id': v['ID'], 'name': v.get('HostName'), 'online': v.get('Online'),
                      'kind': 'tailscale-peer'} for v in data['Peer'].values()]
        else:
            items = [{'id': v['selfLink'], 'name': v.get('name'), 'status': v.get('status'),
                      'kind': 'gcloud-compute-instance'} for v in data]
        return {'items': items}
    except (OSError, subprocess.SubprocessError, ValueError, KeyError, TypeError, AttributeError) as exc:
        detail = exc.stderr.strip() if isinstance(exc, subprocess.CalledProcessError) and exc.stderr else str(exc)
        return {'error': detail}


def main():
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest='command', required=True)
    listing = sub.add_parser('list')
    listing.add_argument('--tailscale', action='store_true')
    listing.add_argument('--gcloud', action='store_true')
    enqueue = sub.add_parser('enqueue')
    for option in ('db', 'task', 'agent', 'target'):
        enqueue.add_argument('--' + option, required=True)
    enqueue.add_argument('--repo')
    enqueue.add_argument('--skill', action='append', default=[])
    args = parser.parse_args()
    if args.command == 'enqueue':
        if any(not value.strip() for value in [args.task, args.agent, args.target, *args.skill]):
            parser.error('task, agent, target, and skills must not be empty')
        try:
            os.umask(0o077)
            fd = os.open(args.db, os.O_RDWR | os.O_CREAT | os.O_NOFOLLOW, 0o600)
            try:
                info = os.fstat(fd)
                if not stat.S_ISREG(info.st_mode) or info.st_uid != os.geteuid() or info.st_mode & 0o077:
                    raise ValueError('database must be a private regular file owned by the current user')
            finally:
                os.close(fd)
            with sqlite3.connect(args.db) as conn:
                conn.execute('CREATE TABLE IF NOT EXISTS jobs (id INTEGER PRIMARY KEY, task TEXT NOT NULL, agent TEXT NOT NULL, target TEXT NOT NULL, repo TEXT, skills TEXT NOT NULL, status TEXT NOT NULL)')
                cursor = conn.execute('INSERT INTO jobs (task, agent, target, repo, skills, status) VALUES (?, ?, ?, ?, ?, ?)', (args.task, args.agent, args.target, args.repo, json.dumps(args.skill), 'queued'))
                job_id = cursor.lastrowid
            print(json.dumps({'id': job_id, 'status': 'queued'}))
            return 0
        except (OSError, ValueError, sqlite3.Error) as exc:
            print('enqueue: ' + str(exc), file=sys.stderr)
            return 1
    if args.command == 'list':
        sources = {name: inventory(name) for name in ('tailscale', 'gcloud') if getattr(args, name)}
        print(json.dumps({'sources': sources}))
        return int(any('error' in result for result in sources.values()))
    return 0

if __name__ == '__main__':
    sys.exit(main())
