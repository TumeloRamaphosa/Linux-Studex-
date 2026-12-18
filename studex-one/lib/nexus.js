// Nexus: the terminal face of Studex One. Pure functions only (parsing, joining,
// grouping, rendering) so the CLI in bin/nexus.mjs stays thin and testable.
import { TRACKER_STATUS } from './tracker.js';

export const STALE_MINUTES = 30;

// Board columns over the tracker's own statuses. The tracker model has no "review"
// status, so a waiting entry whose text starts with "[review]" goes to review, as do
// pending founder approvals.
export const BOARD_COLUMNS = ['queued', 'working', 'blocked', 'review', 'done'];
const COLUMN_OF = { waiting: 'queued', progress: 'working', blocked: 'blocked', alert: 'blocked', done: 'done', shipped: 'done' };
const ALIASES = { queued: 'waiting', queue: 'waiting', todo: 'waiting', working: 'progress', wip: 'progress', 'in-progress': 'progress', started: 'progress', complete: 'done', completed: 'done', failed: 'alert', error: 'alert' };
export const REVIEW_TAG = '[review]';

// Map a friendly status to a tracker status. Returns { status, text } because "review" is
// carried as a tagged waiting entry.
export function toTrackerStatus(input, text) {
  const s = String(input || '').toLowerCase();
  if (s === 'review') return { status: 'waiting', text: text.startsWith(REVIEW_TAG) ? text : `${REVIEW_TAG} ${text}` };
  const status = TRACKER_STATUS.includes(s) ? s : ALIASES[s];
  if (!status) throw new Error(`unknown status "${input}". Use: ${[...TRACKER_STATUS, 'queued', 'working', 'review'].join(', ')}`);
  return { status, text };
}

export function columnFor(entry) {
  if (entry.status === 'waiting' && entry.text.startsWith(REVIEW_TAG)) return 'review';
  return COLUMN_OF[entry.status] || 'working';
}

export const shortHost = (h) => String(h || '').toLowerCase().replace(/\.$/, '').split('.')[0];

export function parseTailscale(data) {
  const out = [];
  const add = (v, self) => v && out.push({
    name: shortHost(v.HostName || v.DNSName), online: Boolean(v.Online || self),
    ip: (v.TailscaleIPs || [])[0] || null, os: v.OS || null, lastSeen: v.LastSeen || null, self,
  });
  add(data.Self, true);
  for (const v of Object.values(data.Peer || {})) add(v, false);
  return out.filter((m) => m.name);
}

export function parseGcloud(data) {
  return (Array.isArray(data) ? data : []).map((v) => ({
    name: shortHost(v.name), status: v.status || 'UNKNOWN',
    zone: v.zone ? String(v.zone).split('/').pop() : null,
    ip: v.networkInterfaces?.[0]?.networkIP || null,
  })).filter((m) => m.name);
}

// Latest tracker entry per key, newest last in the input.
function latestBy(entries, key) {
  const m = new Map();
  for (const e of entries) {
    const k = key(e);
    if (k) m.set(k, e);
  }
  return m;
}

const ageMin = (at, now) => (now.getTime() - new Date(at).getTime()) / 60e3;

// Join inventory with tracker heartbeats. A machine is OFFLINE when no source says it is up,
// STALE when up but nothing reported from it for STALE_MINUTES, LIVE otherwise.
// Being up is not proof work is done; only a recent tracker entry counts as a heartbeat.
export function fleetStatus({ tailscale = [], gcloud = [], entries = [], now = new Date(), staleMinutes = STALE_MINUTES }) {
  const machines = new Map();
  const get = (name) => machines.get(name) || machines.set(name, { name, sources: [], online: false }).get(name);
  for (const t of tailscale) {
    const m = get(t.name);
    m.sources.push('ts');
    m.tailscale = t;
    m.online ||= t.online;
  }
  for (const g of gcloud) {
    const m = get(g.name);
    m.sources.push('gce');
    m.gcloud = g;
    m.zone = g.zone;
    m.online ||= g.status === 'RUNNING';
  }
  const byMachine = latestBy(entries, (e) => e.machine && shortHost(e.machine));
  for (const [host, e] of byMachine) if (!machines.has(host)) get(host).sources.push('tracker');
  const rows = [...machines.values()].map((m) => {
    const last = byMachine.get(m.name) || null;
    const age = last ? ageMin(last.at, now) : null;
    const known = m.sources.some((s) => s !== 'tracker');
    let state;
    if (known && !m.online) state = 'OFFLINE';
    else if (!last || age > staleMinutes) state = 'STALE';
    else state = 'LIVE';
    return { ...m, state, last, ageMinutes: age };
  });
  const order = { LIVE: 0, STALE: 1, OFFLINE: 2 };
  rows.sort((a, b) => order[a.state] - order[b.state] || a.name.localeCompare(b.name));
  const agents = [...latestBy(entries, (e) => e.agent).values()].map((e) => {
    const age = ageMin(e.at, now);
    return { agent: e.agent, machine: e.machine || null, status: e.status, column: columnFor(e), text: e.text, at: e.at, ageMinutes: age, stale: age > staleMinutes };
  }).sort((a, b) => a.ageMinutes - b.ageMinutes);
  return { machines: rows, agents };
}

// Board: each agent's latest entry sits in one column; pending approvals sit in review.
export function board({ entries = [], approvals = [], now = new Date(), doneLimit = 5 }) {
  const cols = Object.fromEntries(BOARD_COLUMNS.map((c) => [c, []]));
  for (const e of latestBy(entries, (x) => x.agent).values()) {
    cols[columnFor(e)].push({ kind: 'agent', who: e.agent, machine: e.machine || null, text: e.text, at: e.at, ageMinutes: ageMin(e.at, now) });
  }
  for (const a of approvals.filter((x) => x.status === 'pending')) {
    cols.review.push({ kind: 'approval', who: a.requestedBy, text: `approve ${a.action}${a.target ? ' ' + a.target : ''} (${a.id.slice(0, 8)})`, at: a.requestedAt, ageMinutes: ageMin(a.requestedAt, now) });
  }
  for (const c of BOARD_COLUMNS) cols[c].sort((a, b) => a.ageMinutes - b.ageMinutes);
  const hiddenDone = Math.max(0, cols.done.length - doneLimit);
  cols.done = cols.done.slice(0, doneLimit);
  return { columns: cols, hiddenDone };
}

// POSIX single-quote escaping for printed and executed commands.
export const shq = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;

// The command a dispatch should run. Local means the hub this CLI runs on.
export function dispatchCommand({ machine, task, local, zone = null, auto = null, repoDir = null, viaTailscale = false }) {
  const droid = ['droid', 'exec', ...(auto ? ['--auto', auto] : []), shq(task)].join(' ');
  if (local) return repoDir ? `cd ${shq(repoDir)} && ${droid}` : droid;
  if (viaTailscale) return `ssh ${shq(machine)} ${shq(droid)}`;
  return ['gcloud', 'compute', 'ssh', shq(machine), ...(zone ? ['--zone', shq(zone)] : []), '--quiet', '--command', shq(droid)].join(' ');
}

export function fmtAge(min) {
  if (min == null) return 'never';
  if (min < 1) return 'now';
  if (min < 60) return `${Math.floor(min)}m`;
  if (min < 48 * 60) return `${Math.floor(min / 60)}h`;
  return `${Math.floor(min / 1440)}d`;
}

// Rendering. Plain ANSI, no box drawing, so it reads on a phone at ~50 columns.
export function painter(color = true) {
  const w = (code) => (s) => (color ? `\x1b[${code}m${s}\x1b[0m` : String(s));
  return { bold: w('1'), dim: w('2'), red: w('31'), green: w('32'), yellow: w('33'), cyan: w('36'), orange: w('38;5;208') };
}

const clip = (s, n) => (s.length > n ? s.slice(0, Math.max(0, n - 1)) + '~' : s);

export function renderStatus(fs, { width = 50, color = true, sources = {} } = {}) {
  const p = painter(color);
  const tag = { LIVE: p.green('LIVE   '), STALE: p.yellow('STALE  '), OFFLINE: p.red('OFFLINE') };
  const out = [p.bold(p.orange('FLEET')) + p.dim(` stale>${STALE_MINUTES}m`)];
  for (const [name, s] of Object.entries(sources)) if (s && s.error) out.push(p.dim(clip(`${name}: unavailable (${s.error})`, width)));
  if (!fs.machines.length) out.push(p.dim('  no machines found'));
  for (const m of fs.machines) {
    const head = `${m.name} ${p.dim(m.sources.join('+'))}`;
    out.push(`${tag[m.state]} ${head}`);
    if (m.last) out.push(p.dim(clip(`        ${fmtAge(m.ageMinutes)} ${m.last.agent}/${m.last.status}: ${m.last.text}`, width)));
    else out.push(p.dim('        no tracker heartbeat from here'));
  }
  out.push('', p.bold(p.orange('AGENTS')) + p.dim(' latest tracker entry'));
  if (!fs.agents.length) out.push(p.dim('  no tracker entries yet'));
  for (const a of fs.agents) {
    const flag = a.stale ? p.yellow('STALE ') : p.green('fresh ');
    out.push(flag + clip(`${a.agent}${a.machine ? '@' + a.machine : ''} ${a.status} ${fmtAge(a.ageMinutes)}`, width - 6));
    out.push(p.dim(clip(`      ${a.text}`, width)));
  }
  return out.join('\n');
}

export function renderBoard(b, { width = 50, color = true } = {}) {
  const p = painter(color);
  const head = { queued: p.cyan, working: p.green, blocked: p.red, review: p.yellow, done: p.dim };
  const out = [];
  for (const c of BOARD_COLUMNS) {
    const items = b.columns[c];
    out.push(head[c](p.bold(`${c.toUpperCase()} (${items.length}${c === 'done' && b.hiddenDone ? `+${b.hiddenDone}` : ''})`)));
    for (const i of items) {
      const who = i.kind === 'approval' ? `${i.who} [approval]` : `${i.who}${i.machine ? '@' + i.machine : ''}`;
      out.push(clip(`  ${who} ${fmtAge(i.ageMinutes)}`, width));
      out.push(p.dim(clip(`    ${i.text}`, width)));
    }
  }
  return out.join('\n');
}
