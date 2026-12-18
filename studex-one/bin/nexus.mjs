#!/usr/bin/env node
// nexus: terminal command centre for Studex One. Zero dependencies.
// Talks to the Studex One API (NEXUS_API, default http://127.0.0.1:4100) and reads
// fleet inventory from tailscale and gcloud when they are installed.
import { execFile, spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  board, dispatchCommand, fleetStatus, painter, parseGcloud, parseTailscale,
  renderBoard, renderStatus, shortHost, toTrackerStatus,
} from '../lib/nexus.js';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const API = (process.env.NEXUS_API || 'http://127.0.0.1:4100').replace(/\/+$/, '').replace(/\/api\/one$/, '') + '/api/one';
const HOST = shortHost(process.env.NEXUS_MACHINE || os.hostname());
const color = !process.env.NO_COLOR && (Boolean(process.env.FORCE_COLOR) || process.stdout.isTTY);
const width = () => Math.max(40, Math.min(process.stdout.columns || 50, 100) - 1);
const p = painter(color);

const USAGE = `nexus - Studex One terminal command centre

  nexus status [--json] [--no-gcloud]
  nexus board [--json]
  nexus log <agent> <status> <text...>
  nexus approvals [pending|approved|...]
  nexus audit [limit]
  nexus dispatch <agent> <machine> <task...>
         [--auto low|medium|high] [--zone Z]
         [--ssh] [--run]
  nexus watch [secs] [--no-gcloud]

status: progress done waiting blocked alert
        shipped, plus aliases queued working
        review
env: NEXUS_API (${API.replace(/\/api\/one$/, '')})
     NEXUS_MACHINE (this host: ${HOST})
     NEXUS_GCLOUD=0 skips gcloud`;

class ApiError extends Error {}

async function api(pathname, { method = 'GET', body } = {}) {
  let r;
  try {
    r = await fetch(API + pathname, {
      method, headers: { 'content-type': 'application/json', 'x-agent': 'nexus' },
      body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(10e3),
    });
  } catch (e) {
    throw new ApiError(`Studex One API unreachable at ${API} (${e.cause?.code || e.message})`);
  }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(`${method} ${pathname} -> ${r.status}: ${data.error || 'error'}`);
  return data;
}

function run(cmd, args, timeout = 20e3) {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout, maxBuffer: 16 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) return resolve({ error: (err.code === 'ENOENT' ? 'not installed' : (String(stderr).trim().split('\n').pop() || err.message)).slice(0, 120) });
      try { resolve({ data: JSON.parse(stdout) }); } catch { resolve({ error: 'unreadable JSON' }); }
    });
  });
}

// Inventory sources mirror tools/vm-command/vm_command.py. NEXUS_FLEET_FILE replaces both
// with a saved {"tailscale": ..., "gcloud": ...} document (tests, offline use).
async function inventory({ gcloud = true } = {}) {
  if (process.env.NEXUS_FLEET_FILE) {
    const doc = JSON.parse(readFileSync(process.env.NEXUS_FLEET_FILE, 'utf8'));
    return { tailscale: { items: parseTailscale(doc.tailscale || {}) }, gcloud: { items: parseGcloud(doc.gcloud || []) } };
  }
  const [ts, gc] = await Promise.all([
    run('tailscale', ['status', '--json']),
    gcloud && process.env.NEXUS_GCLOUD !== '0' ? run('gcloud', ['compute', 'instances', 'list', '--format=json', '--quiet'], 45e3) : { skipped: true },
  ]);
  return {
    tailscale: ts.error ? { error: ts.error, items: [] } : { items: parseTailscale(ts.data) },
    gcloud: gc.skipped ? { items: [] } : gc.error ? { error: gc.error, items: [] } : { items: parseGcloud(gc.data) },
  };
}

async function trackerEntries() {
  return (await api('/tracker')).entries || [];
}

async function statusView({ gcloudInv, json = false } = {}) {
  const inv = gcloudInv || await inventory();
  let entries = [];
  let apiErr = null;
  try { entries = await trackerEntries(); } catch (e) { apiErr = e.message; }
  const fs = fleetStatus({ tailscale: inv.tailscale.items, gcloud: inv.gcloud.items, entries });
  if (json) return JSON.stringify({ ...fs, sources: { tailscale: inv.tailscale.error || 'ok', gcloud: inv.gcloud.error || 'ok', api: apiErr || 'ok' } }, null, 2);
  const text = renderStatus(fs, { width: width(), color, sources: { tailscale: inv.tailscale, gcloud: inv.gcloud } });
  if (apiErr) process.exitCode = 2;
  return apiErr ? `${p.red(apiErr)}\n${text}` : text;
}

async function boardView({ json = false } = {}) {
  const [entries, approvals] = await Promise.all([trackerEntries(), api('/approvals').then((r) => r.items || [])]);
  const b = board({ entries, approvals });
  return json ? JSON.stringify(b, null, 2) : renderBoard(b, { width: width(), color });
}

function takeFlags(args, spec) {
  const flags = {};
  const rest = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    const name = a.startsWith('--') ? a.slice(2) : null;
    if (name && spec[name] === 'value') flags[name] = args[++i];
    else if (name && spec[name] === 'bool') flags[name] = true;
    else rest.push(a);
  }
  return { flags, rest };
}

async function cmdLog([agent, status, ...words]) {
  const raw = words.join(' ').trim();
  if (!agent || !status || !raw) throw new Error('usage: nexus log <agent> <status> <text...>');
  const { status: s, text } = toTrackerStatus(status, raw);
  const e = await api('/tracker', { method: 'POST', body: { agent, status: s, text, machine: HOST } });
  console.log(`${p.green('logged')} ${e.at.slice(0, 16).replace('T', ' ')} ${e.agent}@${e.machine || '?'} ${e.status}: ${e.text}`);
}

async function cmdApprovals([status]) {
  const { items = [], gatedActions = [] } = await api('/approvals' + (status ? `?status=${encodeURIComponent(status)}` : ''));
  console.log(p.bold(p.orange(`APPROVALS (${items.length})`)) + p.dim(' founder decides in the UI/API'));
  if (!items.length) console.log(p.dim('  none'));
  for (const a of items) {
    console.log(`${a.status === 'pending' ? p.yellow(a.status) : p.dim(a.status)} ${a.action} ${a.target || ''}`.trimEnd());
    console.log(p.dim(`  ${a.id.slice(0, 8)} by ${a.requestedBy} ${a.requestedAt.slice(0, 16).replace('T', ' ')}`));
  }
  console.log(p.dim(`gated: ${gatedActions.length} actions`));
}

async function cmdAudit([limit]) {
  const n = Math.max(1, Math.min(Number(limit) || 15, 200));
  const [{ events = [] }, v] = await Promise.all([api(`/audit?limit=${n}`), api('/audit/verify')]);
  console.log(p.bold(p.orange('AUDIT')) + ' chain ' + (v.ok ? p.green(`ok (${v.length} events)`) : p.red(`BROKEN at ${v.brokenAt}`)));
  for (const e of events) {
    const d = e.detail && Object.keys(e.detail).length ? ' ' + JSON.stringify(e.detail) : '';
    console.log(`${p.dim(e.at.slice(5, 16).replace('T', ' '))} ${e.actor} ${e.action}`);
    if (d) console.log(p.dim(`  ${d.trim().slice(0, width() - 2)}`));
  }
}

const isLocal = (m) => ['local', 'hub', 'localhost', 'self', HOST].includes(shortHost(m));

async function cmdDispatch(args) {
  const { flags, rest } = takeFlags(args, { run: 'bool', ssh: 'bool', auto: 'value', zone: 'value' });
  const [agent, machine, ...words] = rest;
  const task = words.join(' ').trim();
  if (!agent || !machine || !task) throw new Error('usage: nexus dispatch <agent> <machine> <task...> [--run]');
  if (flags.auto && !['low', 'medium', 'high'].includes(flags.auto)) throw new Error('--auto must be low, medium or high');
  const local = isLocal(machine);
  const target = local ? HOST : shortHost(machine);
  let zone = flags.zone || null;
  if (!local && !flags.ssh && !zone) {
    const inv = await inventory();
    zone = inv.gcloud.items.find((g) => g.name === target)?.zone || null;
  }
  const cmd = dispatchCommand({ machine: target, task, local, zone, auto: flags.auto, repoDir: local ? REPO : null, viaTailscale: flags.ssh });
  const e = await api('/tracker', { method: 'POST', body: { agent, status: 'waiting', text: `dispatch to ${target}: ${task}`, machine: target } });
  console.log(`${p.green('queued')} ${e.agent}@${target} (tracker ${e.at.slice(11, 16)}Z)`);
  console.log(p.dim('command:'));
  console.log(cmd);
  if (!flags.run) {
    console.log(p.dim('not run. add --run to execute here, or'));
    console.log(p.dim(`report with: nexus log ${agent} working ...`));
    return;
  }
  await api('/tracker', { method: 'POST', body: { agent, status: 'progress', text: `started: ${task}`, machine: target } });
  const code = await new Promise((resolve) => spawn('sh', ['-c', cmd], { stdio: 'inherit' }).on('exit', (c) => resolve(c ?? 1)).on('error', () => resolve(127)));
  const done = code === 0;
  await api('/tracker', { method: 'POST', body: { agent, status: done ? 'done' : 'alert', text: `${done ? 'finished' : `exit ${code}`}: ${task}`, machine: target } });
  console.log(done ? p.green('finished') : p.red(`exit ${code}`));
  process.exitCode = code;
}

async function cmdWatch(args) {
  const { flags, rest } = takeFlags(args, { 'no-gcloud': 'bool' });
  const secs = Math.max(3, Number(rest[0]) || 15);
  let inv = null;
  let invAt = 0;
  for (;;) {
    // Fleet inventory (gcloud especially) is slow, so refresh it at most every two minutes.
    if (!inv || Date.now() - invAt > 120e3) { inv = await inventory({ gcloud: !flags['no-gcloud'] }); invAt = Date.now(); }
    let body;
    try {
      body = `${await statusView({ gcloudInv: inv })}\n\n${p.bold(p.orange('BOARD'))}\n${await boardView()}`;
    } catch (e) {
      body = p.red(e.message);
    }
    const head = p.dim(`nexus ${new Date().toISOString().slice(11, 19)}Z every ${secs}s  ^C quits`);
    process.stdout.write(`\x1b[2J\x1b[H${head}\n${body}\n`);
    await new Promise((r) => setTimeout(r, secs * 1e3));
  }
}

async function main(argv) {
  const [cmd, ...args] = argv;
  switch (cmd) {
    case 'status': {
      const { flags } = takeFlags(args, { json: 'bool', 'no-gcloud': 'bool' });
      const inv = await inventory({ gcloud: !flags['no-gcloud'] });
      return console.log(await statusView({ gcloudInv: inv, json: flags.json }));
    }
    case 'board': return console.log(await boardView({ json: args.includes('--json') }));
    case 'log': return cmdLog(args);
    case 'approvals': return cmdApprovals(args);
    case 'audit': return cmdAudit(args);
    case 'dispatch': return cmdDispatch(args);
    case 'watch': return cmdWatch(args);
    case undefined: case 'help': case '-h': case '--help': return console.log(USAGE);
    default: throw new Error(`unknown command "${cmd}"\n\n${USAGE}`);
  }
}

main(process.argv.slice(2)).catch((e) => {
  console.error(p.red(e.message));
  process.exitCode = e instanceof ApiError ? 2 : 1;
});
