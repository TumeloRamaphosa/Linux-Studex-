// Loads the source-backed data: the committed public aggregates (counts only),
// the optional private snapshot (row-level, never committed) and the GitHub snapshot.
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const readJson = (rel) => JSON.parse(readFileSync(path.join(ROOT, rel), 'utf8'));

export const divisions = () => readJson('data/public/divisions.json').divisions;

// Map a free-text company label from Notion to a division id. Unknown labels roll up to the group.
export function divisionFor(label) {
  if (!label) return 'group';
  const l = label.toLowerCase();
  for (const d of divisions()) {
    if (d.id === 'group') continue;
    if ((d.aliases || []).some((a) => a.toLowerCase() === l)) return d.id;
  }
  return 'group';
}

export function loadPrivateSnapshot(dir = path.join(ROOT, 'data', 'private')) {
  if (process.env.STUDEX_ONE_PUBLIC_ONLY === '1') return null;
  const file = path.join(dir, 'source-snapshot.json');
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
}

const count = (rows, key) => rows.reduce((a, r) => ((a[r[key] ?? 'None'] = (a[r[key] ?? 'None'] || 0) + 1), a), {});

function byDivision(rows, labelKey, summarise) {
  const out = {};
  for (const r of rows) (out[divisionFor(r[labelKey])] ||= []).push(r);
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, summarise(v)]));
}

// Turn the private row-level snapshot into public-safe aggregates (no titles, names or amounts).
export function aggregate(snapshot) {
  const fb = snapshot.factoryBoard;
  const fbSummary = (rows) => ({ total: rows.length, byStage: count(rows, 'stage'), byGate: count(rows, 'gate'), byPriority: count(rows, 'priority'), withEvidence: rows.filter((r) => r.evidence).length });
  const vmSummary = (rows) => ({ total: rows.length, byStatus: count(rows, 'status'), byProvider: count(rows, 'provider'), byType: count(rows, 'type'), spendProposals: rows.filter((r) => r.monthlyCostZar).length });
  const mechSummary = (rows) => ({ total: rows.length, byStatus: count(rows, 'status'), byKind: count(rows, 'kind') });
  const mechDivision = (m) => (m.kind === 'client' ? 'group' : divisionFor(m.company === 'Studex (orchestrator mech)' ? 'Studex Group' : m.company));
  const mechs = {};
  for (const m of snapshot.mechs) (mechs[mechDivision(m)] ||= []).push(m);
  return {
    retrievedAt: snapshot.retrievedAt,
    sources: snapshot.sources,
    note: 'Counts only. Built from the private snapshot by bin/build-public-snapshot.mjs. No task titles, machine names, client names or amounts.',
    factoryBoard: { group: fbSummary(fb), byDivision: byDivision(fb, 'company', fbSummary) },
    vmRegistry: { group: vmSummary(snapshot.vmRegistry), byDivision: byDivision(snapshot.vmRegistry, 'company', vmSummary) },
    mechs: { group: mechSummary(snapshot.mechs), byDivision: Object.fromEntries(Object.entries(mechs).map(([k, v]) => [k, mechSummary(v)])) },
    agentDashboard: { total: snapshot.agentDashboard.length, byDataSource: count(snapshot.agentDashboard, 'dataSource') },
    businesses: { total: snapshot.businesses.length, ceoNamed: snapshot.businessesCeoNamed },
  };
}

export function loadSources({ includePrivate = true } = {}) {
  const priv = includePrivate ? loadPrivateSnapshot() : null;
  const aggregates = readJson('data/public/source-aggregates.json');
  const github = readJson('data/public/github-snapshot.json');
  return { aggregates, github, private: priv };
}
