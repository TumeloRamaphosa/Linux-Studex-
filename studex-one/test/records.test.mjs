import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FactoryTracker } from '../lib/tracker.js';
import { store } from './helpers.mjs';

test('a real ticket feed replaces synthetic tickets and flips the label to source', () => {
  const s = store();
  const before = s.department('support').metrics.find((m) => m.id === 'support.open-tickets');
  assert.equal(before.provenance.kind, 'synthetic');
  s.addRecord('tickets', { id: 't-1', divisionId: 'meat', status: 'open', priority: 'high', channel: 'email', openedAt: '2026-12-15T07:00:00Z', resolvedAt: null }, 'n8n');
  const after = s.department('support').metrics.find((m) => m.id === 'support.open-tickets');
  assert.equal(after.provenance.kind, 'source');
  assert.equal(after.value, 1);
  assert.equal(s.department('support', 'coffee').metrics.find((m) => m.id === 'support.open-tickets').value, 0);
  assert.equal(s.audit.events.at(-1).action, 'record.tickets.added');
});

test('invalid records and unknown divisions are rejected', () => {
  const s = store();
  assert.throws(() => s.addRecord('tickets', { id: 'x', divisionId: 'meat', status: 'lost', priority: 'high', openedAt: 'now' }), /Invalid ticket/);
  assert.throws(() => s.addRecord('clients', { id: 'x', name: 'n', divisionId: 'atlantis', stage: 'lead' }), /Unknown division/);
  assert.throws(() => s.addRecord('payments', {}), /Unknown entity/);
});

test('factory tracker keeps a ten-minute window and renders markdown', () => {
  let t = new Date('2026-12-15T06:00:00Z');
  const tr = new FactoryTracker({ clock: () => t.toISOString() });
  tr.add({ agent: 'zuzu', text: 'tests green' });
  t = new Date('2026-12-15T06:20:00Z');
  tr.add({ agent: 'rumo', status: 'shipped', text: 'draft PR opened' });
  const s = tr.summary(10, new Date('2026-12-15T06:25:00Z'));
  assert.equal(s.count, 1);
  assert.equal(s.entries[0].agent, 'rumo');
  assert.match(tr.toMarkdown(), /\| 2026-12-15 06:00 \| zuzu \| progress \| tests green \|/);
  assert.throws(() => tr.add({ text: '' }), /text is required/);
});
