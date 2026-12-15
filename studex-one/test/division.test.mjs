import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DIVISIONS, store } from './helpers.mjs';

const val = (s, dept, div, id) => s.department(dept, div).metrics.find((m) => m.id === id).value;

test('group-wide counts equal the sum of every division (additive metrics)', () => {
  const s = store();
  const parts = DIVISIONS.filter((d) => d !== 'all');
  for (const [dept, id] of [['engineering', 'eng.factory-board'], ['people', 'people.machines'], ['governance', 'gov.kyc-pending'], ['sales', 'sales.pipeline'], ['support', 'support.open-tickets'], ['marketing', 'mkt.content-queue']]) {
    const total = parts.reduce((a, d) => a + (val(s, dept, d, id) || 0), 0);
    assert.equal(total, val(s, dept, 'all', id), id);
  }
});

test('a division with no source rows says so instead of inventing a number', () => {
  const s = store();
  const m = s.department('engineering', 'wheat').metrics.find((x) => x.id === 'eng.factory-board');
  assert.equal(m.value, 0);
  assert.match(m.note, /No records for this division/);
  assert.equal(s.department('engineering', 'wheat').metrics.find((x) => x.id === 'eng.open-prs').value, null);
});

test('unknown division is rejected', () => {
  assert.throws(() => store().department('executive', 'atlantis'), /Unknown division/);
});
