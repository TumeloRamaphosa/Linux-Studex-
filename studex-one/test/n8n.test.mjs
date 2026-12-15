import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { library } from '../n8n/definitions.mjs';
import { toExport } from '../lib/n8n.js';
import { ROOT } from '../lib/sources.js';

const exports = library.map((d) => ({ def: d, wf: JSON.parse(readFileSync(path.join(ROOT, 'n8n', 'workflows', `${d.id}.json`), 'utf8')) }));

test('committed exports are up to date with the definitions', () => {
  for (const { def, wf } of exports) assert.deepEqual(wf, JSON.parse(JSON.stringify(toExport(def))), def.id);
});

test('every workflow is exported inactive', () => {
  for (const { wf } of exports) assert.equal(wf.active, false, wf.name);
});

test('connections only reference real nodes and node names are unique', () => {
  for (const { wf } of exports) {
    const names = wf.nodes.map((n) => n.name);
    assert.equal(new Set(names).size, names.length, wf.name);
    for (const [from, c] of Object.entries(wf.connections)) {
      assert.ok(names.includes(from), `${wf.name}: ${from}`);
      for (const t of c.main.flat()) assert.ok(names.includes(t.node), `${wf.name}: ${t.node}`);
    }
  }
});

test('every External node sits downstream of a Gate node', () => {
  for (const { wf } of exports) {
    const parents = {};
    for (const [from, c] of Object.entries(wf.connections)) for (const t of c.main.flat()) (parents[t.node] ||= []).push(from);
    const gated = (name, seen = new Set()) => (parents[name] || []).some((p) => !seen.has(p) && (seen.add(p), p.startsWith('Gate:') || gated(p, seen)));
    for (const n of wf.nodes.filter((x) => x.name.startsWith('External:'))) assert.ok(gated(n.name), `${wf.name}: ${n.name} has no gate`);
  }
});

test('no credentials in git, and Gmail only drafts', () => {
  for (const { wf } of exports) {
    for (const n of wf.nodes) {
      for (const c of Object.values(n.credentials || {})) assert.match(c.id, /^PLACEHOLDER_/, `${wf.name}: ${n.name}`);
      if (n.type === 'n8n-nodes-base.gmail') assert.equal(n.parameters.resource, 'draft', `${wf.name}: ${n.name}`);
    }
    assert.doesNotMatch(JSON.stringify(wf), /https?:\/\/(?!localhost)[a-z0-9.-]+\.(com|net|io|ai|dev|app)/i, `${wf.name} hard-codes a URL`);
  }
});

test('the tracker workflow runs every ten minutes', () => {
  const wf = exports.find((e) => e.def.id === 'one-factory-tracker').wf;
  assert.deepEqual(wf.nodes[0].parameters.rule.interval[0], { field: 'minutes', minutesInterval: 10 });
});
