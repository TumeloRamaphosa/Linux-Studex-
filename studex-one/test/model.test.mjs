import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validate } from '../lib/validate.js';
import { store } from './helpers.mjs';

test('eight departments in the order of the brief', () => {
  const s = store();
  assert.deepEqual(s.departments.map((d) => d.name), [
    'Executive Office', 'Marketing Factory', 'Sales Command', 'Client Support',
    'Finance Office', 'Engineering Factory', 'People and Agent Resources', 'Legal, Security and Governance',
  ]);
});

test('every agent named in the brief has the responsibility it was given', () => {
  const s = store();
  const want = { bloop: 'UI and design system', toro: 'Application development', quill: 'Architecture and requirements', nibb: 'Integration research', vexa: 'Independent review', zuzu: 'Automated testing', plix: 'Documentation', rumo: 'Release preparation', hermes: 'Project management', openclaw: 'Authorized execution' };
  for (const [id, resp] of Object.entries(want)) assert.equal(s.agents.find((a) => a.id === id)?.responsibility, resp, id);
  assert.deepEqual(s.agents.filter((a) => a.authority === 'approve').map((a) => a.id), ['founder'], 'only the founder approves');
  assert.equal(s.agents.find((a) => a.id === 'openclaw').authority, 'execute-after-approval');
});

test('every department metric id resolves for every department', () => {
  const s = store();
  for (const d of s.departments) {
    const v = s.department(d.id);
    assert.equal(v.metrics.length >= d.metrics.length, true, d.id);
  }
});

test('validator rejects bad records', () => {
  assert.ok(validate({ id: 'x', divisionId: 'meat', status: 'nope', priority: 'low', openedAt: 'x', provenance: { kind: 'source', source: 'abc' } }, 'ticket').length);
  assert.ok(validate({ id: 'x', name: 'y', divisionId: 'meat', stage: 'won', valueZar: -1, provenance: { kind: 'made-up', source: 'abc' } }, 'client').length >= 2);
  assert.deepEqual(validate({ id: 'x', name: 'y', divisionId: 'meat', stage: 'won', valueZar: 10, provenance: { kind: 'source', source: 'abc' } }, 'client'), []);
});
