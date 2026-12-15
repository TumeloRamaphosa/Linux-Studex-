import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { aggregate, loadPrivateSnapshot, ROOT } from '../lib/sources.js';
import { DIVISIONS, store } from './helpers.mjs';

const KINDS = new Set(['source', 'live', 'derived', 'synthetic']);

test('every metric in every department and division carries a provenance label', () => {
  const s = store();
  for (const d of s.departments) for (const div of DIVISIONS) {
    for (const m of s.department(d.id, div).metrics) {
      assert.ok(KINDS.has(m.provenance.kind), `${d.id}/${div}/${m.id}`);
      assert.ok(m.provenance.source && m.provenance.source.length > 3, `${m.id} names its source`);
      if (m.provenance.kind === 'source') assert.ok(m.provenance.retrievedAt, `${m.id} says when it was read`);
    }
  }
});

test('numbers with no real feed yet are labelled synthetic, never source', () => {
  const s = store();
  const all = s.departments.flatMap((d) => s.department(d.id).metrics);
  for (const id of ['mkt.content-queue', 'mkt.drafts-awaiting', 'sales.pipeline', 'sales.pipeline-value', 'support.open-tickets', 'support.median-resolution', 'fin.ledger-net']) {
    assert.equal(all.find((m) => m.id === id).provenance.kind, 'synthetic', id);
  }
});

test('source-backed headline numbers match the Notion and GitHub snapshots exactly', () => {
  const s = store();
  const a = JSON.parse(readFileSync(path.join(ROOT, 'data/public/source-aggregates.json'), 'utf8'));
  const g = JSON.parse(readFileSync(path.join(ROOT, 'data/public/github-snapshot.json'), 'utf8'));
  const exec = s.department('executive').metrics;
  assert.equal(exec.find((m) => m.id === 'exec.awaiting-founder').value, a.factoryBoard.group.byStage['Awaiting Chief Lord']);
  assert.equal(exec.find((m) => m.id === 'exec.mechs-ready').value, a.mechs.group.byStatus['Ready to deploy']);
  assert.equal(exec.find((m) => m.id === 'exec.additional-spend').value, 0);
  const eng = s.department('engineering').metrics;
  assert.equal(eng.find((m) => m.id === 'eng.open-prs').value, g.openPrs);
  assert.equal(eng.find((m) => m.id === 'eng.factory-board').value, a.factoryBoard.group.total);
});

test('public aggregates are exactly what the private snapshot produces', { skip: !loadPrivateSnapshot() && 'private snapshot not present' }, () => {
  const committed = JSON.parse(readFileSync(path.join(ROOT, 'data/public/source-aggregates.json'), 'utf8'));
  assert.deepEqual(aggregate(loadPrivateSnapshot()), committed);
});

test('nothing committed leaks private titles, machine or client names', { skip: !loadPrivateSnapshot() && 'private snapshot not present' }, () => {
  const p = loadPrivateSnapshot();
  const secrets = [
    ...p.factoryBoard.map((t) => t.task),
    ...p.vmRegistry.map((v) => v.name).filter((n) => n.length > 5 && !['global-markets', 'dark-factory', 'naledi'].includes(n)),
    ...p.mechs.filter((m) => m.kind === 'client').map((m) => m.company),
    ...p.vmRegistry.filter((v) => v.monthlyCostZar).map((v) => String(v.monthlyCostZar)),
  ];
  const files = [];
  const walk = (d) => readdirSync(d).forEach((f) => {
    const full = path.join(d, f);
    if (/private|node_modules|evidence|logs/.test(full)) return;
    statSync(full).isDirectory() ? walk(full) : /\.(json|js|mjs|md|html|css)$/.test(f) && files.push(full);
  });
  walk(ROOT);
  walk(path.join(ROOT, '..', 'docs', 'studex-one'));
  for (const f of files) {
    const body = readFileSync(f, 'utf8');
    for (const s of secrets) assert.ok(!body.includes(s), `${path.relative(ROOT, f)} contains private text: ${s}`);
  }
});

test('committed source aggregates hold counts only (runs everywhere, including CI)', () => {
  const a = JSON.parse(readFileSync(path.join(ROOT, 'data/public/source-aggregates.json'), 'utf8'));
  const allowedStrings = new Set([a.retrievedAt, a.note, ...Object.values(a.sources)]);
  const walk = (v, where) => {
    if (typeof v === 'number') return;
    if (typeof v === 'string') return assert.ok(allowedStrings.has(v), `${where} holds text: ${v}`);
    if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, `${where}.${k}`);
  };
  walk(a, 'aggregates');
  assert.doesNotMatch(JSON.stringify(a), /monthlyCost|"task"|"name"|"company"/);
});
