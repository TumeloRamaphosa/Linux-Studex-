import json
import os
import pathlib
import subprocess
import sys
import tempfile
import unittest

CLI = pathlib.Path(__file__).with_name('vm_command.py')

class CommandTests(unittest.TestCase):
    def test_list_without_sources_is_empty(self):
        p = subprocess.run([sys.executable, str(CLI), 'list'], capture_output=True, text=True)
        self.assertEqual(p.returncode, 0, p.stderr)
        self.assertEqual(json.loads(p.stdout), {'sources': {}})

    def test_enqueue_persists_exact_values_privately_without_execution(self):
        import sqlite3
        with tempfile.TemporaryDirectory() as d:
            db = pathlib.Path(d) / 'jobs.db'
            cmd = [sys.executable, str(CLI), 'enqueue', '--db', str(db), '--task', 'inspect only', '--agent', 'agent A', '--target', 'tailscale:abc', '--repo', 'http://localhost:3000/a/b', '--skill', 'one', '--skill', 'two']
            p = subprocess.run(cmd, capture_output=True, text=True)
            self.assertEqual(p.returncode, 0, p.stderr)
            self.assertEqual(db.stat().st_mode & 0o777, 0o600)
            with sqlite3.connect(db) as conn:
                row = conn.execute('SELECT task, agent, target, repo, skills, status FROM jobs').fetchone()
            self.assertEqual(row, ('inspect only', 'agent A', 'tailscale:abc', 'http://localhost:3000/a/b', '["one", "two"]', 'queued'))
            self.assertEqual(json.loads(p.stdout)['status'], 'queued')

    def test_gcloud_success_preserves_full_target_id(self):
        with tempfile.TemporaryDirectory() as d:
            tool = pathlib.Path(d) / 'gcloud'
            tool.write_text('#!/bin/sh\nprintf \'%s\' \'[{"selfLink":"https://compute.googleapis.com/projects/p/zones/z/instances/v","name":"v","status":"RUNNING"}]\'\n')
            tool.chmod(0o700)
            p = subprocess.run([sys.executable, str(CLI), 'list', '--gcloud'], capture_output=True, text=True, env=dict(os.environ, PATH=d))
            self.assertEqual(p.returncode, 0, p.stderr)
            item = json.loads(p.stdout)['sources']['gcloud']['items'][0]
            self.assertEqual(item['id'], 'https://compute.googleapis.com/projects/p/zones/z/instances/v')
            self.assertEqual(item['kind'], 'gcloud-compute-instance')

    def test_missing_source_reports_error(self):
        with tempfile.TemporaryDirectory() as d:
            p = subprocess.run([sys.executable, str(CLI), 'list', '--tailscale'], capture_output=True, text=True, env=dict(os.environ, PATH=d))
            self.assertNotEqual(p.returncode, 0)
            self.assertIn('error', json.loads(p.stdout)['sources']['tailscale'])

    def test_rejects_insecure_database_and_symlink(self):
        with tempfile.TemporaryDirectory() as d:
            db = pathlib.Path(d) / 'db'
            db.touch(mode=0o644)
            db.chmod(0o644)
            link = pathlib.Path(d) / 'link'
            link.symlink_to(db)
            for path in (db, link):
                p = subprocess.run([sys.executable, str(CLI), 'enqueue', '--db', str(path), '--task', 'x', '--agent', 'a', '--target', 'id'], capture_output=True, text=True)
                self.assertNotEqual(p.returncode, 0)
                self.assertTrue(p.stderr)

    def test_inventory_sources_and_errors(self):
        with tempfile.TemporaryDirectory() as d:
            binpath = pathlib.Path(d)
            (binpath / 'tailscale').write_text('#!/bin/sh\nprintf \'%s\' \'{"Peer":{"node":{"ID":"abc","HostName":"peer1","DNSName":"peer1.example.","Online":true}}}\'\n')
            (binpath / 'tailscale').chmod(0o700)
            (binpath / 'gcloud').write_text('#!/bin/sh\nprintf "denied" >&2\nexit 3\n')
            (binpath / 'gcloud').chmod(0o700)
            env = dict(os.environ, PATH=d)
            p = subprocess.run([sys.executable, str(CLI), 'list', '--tailscale', '--gcloud'], capture_output=True, text=True, env=env)
            self.assertNotEqual(p.returncode, 0)
            result = json.loads(p.stdout)['sources']
            self.assertEqual(result['tailscale']['items'][0]['id'], 'abc')
            self.assertEqual(result['tailscale']['items'][0]['kind'], 'tailscale-peer')
            self.assertIn('denied', result['gcloud']['error'])

if __name__ == '__main__':
    unittest.main()
