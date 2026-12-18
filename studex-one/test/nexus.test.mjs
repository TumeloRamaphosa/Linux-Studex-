import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from '../bin/serve.mjs';
import { board, dispatchCommand, fleetStatus, parseGcloud, parseTailscale, renderBoard, renderStatus, shq, toTrackerStatus } from '../lib/nexus.js';
import { FactoryTracker } from '../lib/tracker.js';
import { store } from './helpers.mjs';

const NEXUS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'nexus.mjs');
const NOW = new Date('2026-12-16T10:00:00Z');
const at = (min) => new Date(NOW.getTime() - min * 60e3).toISOString();
const TS = {
  Self: { HostName: 'studex-nexus-hub', DNSName: 'studex-nexus-hub.tail1.ts.net.', Online: false, TailscaleIPs: ['100.64.0.1'] },
  Peer: {
    a: { HostName: 'macbook-pro-8', Online: true, TailscaleIPs: ['100.64.0.2'] },
    b: { HostName: 'Old-Box', Online: false },
  },
};
const GCE = [
  { name: 'studex-nexus-hub', status: 'RUNNING', zone: 'https://x/zones/africa-south1-a' },
  { name: 'worker-1', status: 'RUNNING', zone: 'https://x/zones/us-central1-a' },
  { name: 'worker-2', status: 'TERMINATED', zone: 'https://x/zones/us-central1-a' },
];

test('nexus parses tailscale and gcloud inventory', () => {
  const ts = parseTailscale(TS);
  assert.deepEqual(ts.map((m) => [m.name, m.online]), [['studex-nexus-hub', true], ['macbook-pro-8', true], ['old-box', false]]);
  const gc = parseGcloud(GCE);
  assert.equal(gc[0].zone, 'africa-south1-a');
  assert.deepEqual(parseGcloud(null), []);
});

test('nexus status marks LIVE, STALE and OFFLINE from heartbeats, not from uptime', () => {
  const entries = [
    { at: at(5), agent: 'droid', status: 'progress', text: 'building', machine: 'studex-nexus-hub' },
    { at: at(45), agent: 'toro', status: 'done', text: 'old work', machine: 'worker-1' },
    { at: at(2), agent: 'hermes', status: 'progress', text: 'no machine' },
  ];
  const fs = fleetStatus({ tailscale: parseTailscale(TS), gcloud: parseGcloud(GCE), entries, now: NOW });
  const state = Object.fromEntries(fs.machines.map((m) => [m.name, m.state]));
  assert.equal(state['studex-nexus-hub'], 'LIVE');
  assert.equal(state['worker-1'], 'STALE', 'running VM with a 45 minute old entry is stale');
  assert.equal(state['macbook-pro-8'], 'STALE', 'online with no heartbeat is stale');
  assert.equal(state['worker-2'], 'OFFLINE');
  assert.equal(state['old-box'], 'OFFLINE');
  assert.deepEqual(fs.machines.find((m) => m.name === 'studex-nexus-hub').sources, ['ts', 'gce']);
  assert.equal(fs.agents.find((a) => a.agent === 'toro').stale, true);
  assert.equal(fs.agents.find((a) => a.agent === 'hermes').stale, false);
  const text = renderStatus(fs, { color: false, width: 50 });
  assert.match(text, /^LIVE {4}studex-nexus-hub ts\+gce$/m);
  assert.match(text, /^OFFLINE worker-2 gce$/m);
  assert.ok(text.split('\n').every((l) => l.length <= 50), 'fits 50 columns');
});

test('nexus board groups each agent by its latest tracker status and adds pending approvals to review', () => {
  const entries = [
    { at: at(50), agent: 'zuzu', status: 'progress', text: 'tests' },
    { at: at(10), agent: 'zuzu', status: 'blocked', text: 'needs fixture' },
    { at: at(9), agent: 'bloop', status: 'waiting', text: 'dispatch: logo' },
    { at: at(8), agent: 'droid', status: 'progress', text: 'deploying' },
    { at: at(7), agent: 'vexa', status: 'waiting', text: '[review] check PR' },
    { at: at(6), agent: 'rumo', status: 'shipped', text: 'pushed' },
    { at: at(5), agent: 'nibb', status: 'alert', text: 'disk 83%' },
  ];
  const approvals = [{ id: 'abcdef123456', action: 'deploy', target: 'hub', requestedBy: 'rumo', status: 'pending', requestedAt: at(3) }, { id: 'x', action: 'publish', requestedBy: 'quill', status: 'rejected', requestedAt: at(3) }];
  const b = board({ entries, approvals, now: NOW });
  const names = (c) => b.columns[c].map((i) => i.who);
  assert.deepEqual(names('queued'), ['bloop']);
  assert.deepEqual(names('working'), ['droid']);
  assert.deepEqual(names('blocked'), ['nibb', 'zuzu']);
  assert.deepEqual(names('review'), ['rumo', 'vexa']);
  assert.deepEqual(names('done'), ['rumo']);
  const text = renderBoard(b, { color: false, width: 50 });
  assert.match(text, /REVIEW \(2\)/);
  assert.match(text, /approve deploy hub \(abcdef12\)/);
  assert.ok(text.split('\n').every((l) => l.length <= 50));
});

test('nexus maps friendly statuses onto the tracker model', () => {
  assert.deepEqual(toTrackerStatus('working', 'x'), { status: 'progress', text: 'x' });
  assert.deepEqual(toTrackerStatus('queued', 'x'), { status: 'waiting', text: 'x' });
  assert.deepEqual(toTrackerStatus('review', 'x'), { status: 'waiting', text: '[review] x' });
  assert.deepEqual(toTrackerStatus('shipped', 'x'), { status: 'shipped', text: 'x' });
  assert.throws(() => toTrackerStatus('vibing', 'x'), /unknown status/);
});

test('nexus dispatch builds quoted commands for the hub, GCE and tailscale ssh', () => {
  const task = "fix it's bug; rm -rf /";
  assert.equal(shq(task), `'fix it'\\''s bug; rm -rf /'`);
  assert.equal(dispatchCommand({ machine: 'hub', task: 'go', local: true, repoDir: '/home/u/linux-studex' }), `cd '/home/u/linux-studex' && droid exec 'go'`);
  assert.equal(dispatchCommand({ machine: 'worker-1', task: 'go', local: false, zone: 'us-central1-a', auto: 'low' }),
    `gcloud compute ssh 'worker-1' --zone 'us-central1-a' --quiet --command 'droid exec --auto low '\\''go'\\'''`);
  assert.equal(dispatchCommand({ machine: 'mac', task: 'go', local: false, viaTailscale: true }), `ssh 'mac' 'droid exec '\\''go'\\'''`);
});

test('tracker keeps an optional machine on entries', () => {
  const tr = new FactoryTracker();
  assert.equal(tr.add({ agent: 'droid', text: 'x', machine: 'Studex-Nexus-Hub;rm' }).machine, 'studex-nexus-hubrm');
  assert.equal('machine' in tr.add({ agent: 'droid', text: 'y' }), false);
});

const cli = (args, env) => new Promise((resolve) => {
  execFile(process.execPath, [NEXUS, ...args], { env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '', NEXUS_MACHINE: 'studex-nexus-hub', ...env } }, (err, stdout, stderr) => resolve({ code: err ? err.code : 0, stdout, stderr }));
});

test('nexus CLI logs, shows board and status, and dispatches against a live server', async (t) => {
  const server = await startServer({ port: 0, store: store() });
  t.after(() => server.close());
  const dir = mkdtempSync(path.join(os.tmpdir(), 'nexus-'));
  const fleet = path.join(dir, 'fleet.json');
  writeFileSync(fleet, JSON.stringify({ tailscale: TS, gcloud: GCE }));
  const env = { NEXUS_API: `http://127.0.0.1:${server.address().port}`, NEXUS_FLEET_FILE: fleet };

  const log = await cli(['log', 'droid', 'working', 'nexus', 'command', 'centre', 'deployed'], env);
  assert.equal(log.code, 0, log.stderr);
  assert.match(log.stdout, /logged .* droid@studex-nexus-hub progress: nexus command centre deployed/);

  const b = await cli(['board'], env);
  assert.match(b.stdout, /WORKING \(1\)\n {2}droid@studex-nexus-hub now\n {4}nexus command centre deployed/);

  const s = await cli(['status'], env);
  assert.match(s.stdout, /^LIVE {4}studex-nexus-hub ts\+gce$/m);
  assert.match(s.stdout, /^STALE {3}worker-1 gce$/m);
  assert.match(s.stdout, /^OFFLINE worker-2 gce$/m);

  const d = await cli(['dispatch', 'toro', 'worker-1', 'run', 'the', 'tests'], env);
  assert.equal(d.code, 0, d.stderr);
  assert.match(d.stdout, /gcloud compute ssh 'worker-1' --zone 'us-central1-a' --quiet --command 'droid exec '\\''run the tests'\\'''/);
  assert.match(d.stdout, /not run/);
  const j = JSON.parse((await cli(['board', '--json'], env)).stdout);
  assert.equal(j.columns.queued[0].who, 'toro');
  assert.equal(j.columns.queued[0].machine, 'worker-1');

  const r = await cli(['dispatch', 'zuzu', 'hub', 'x', '--run'], { ...env, PATH: dir });
  assert.notEqual(r.code, 0, 'droid missing on PATH fails the run');
  const after = JSON.parse((await cli(['board', '--json'], env)).stdout);
  assert.equal(after.columns.blocked[0].who, 'zuzu', 'a failed run is logged as an alert');

  assert.match((await cli(['approvals'], env)).stdout, /APPROVALS \(0\)/);
  assert.match((await cli(['audit', '5'], env)).stdout, /chain ok/);
  assert.equal((await cli(['log', 'droid', 'vibing', 'x'], env)).code, 1);
  assert.equal((await cli(['board'], { NEXUS_API: 'http://127.0.0.1:9' })).code, 2, 'unreachable API exits 2');
});
