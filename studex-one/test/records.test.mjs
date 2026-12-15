import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FactoryTracker } from '../lib/tracker.js';
import { FEED, store } from './helpers.mjs';

test('a real ticket feed replaces synthetic tickets and flips the label to source', () => {
  const s = store();
  const before = s.department('support').metrics.find((m) => m.id === 'support.open-tickets');
  assert.equal(before.provenance.kind, 'synthetic');
  s.addRecord('tickets', { id: 't-1', divisionId: 'meat', status: 'open', priority: 'high', channel: 'email', openedAt: '2026-12-15T07:00:00Z', resolvedAt: null }, 'n8n', { token: FEED });
  const after = s.department('support').metrics.find((m) => m.id === 'support.open-tickets');
  assert.equal(after.provenance.kind, 'source');
  assert.equal(after.value, 1);
  assert.equal(s.department('support', 'coffee').metrics.find((m) => m.id === 'support.open-tickets').value, 0);
  assert.equal(s.audit.events.at(-1).action, 'record.tickets.added');
});

test('invalid records and unknown divisions are rejected', () => {
  const s = store();
  const t = { token: FEED };
  assert.throws(() => s.addRecord('tickets', { id: 'x', divisionId: 'meat', status: 'lost', priority: 'high', openedAt: 'now' }, 'n8n', t), /Invalid ticket/);
  assert.throws(() => s.addRecord('tickets', { id: 'x', divisionId: 'meat', status: 'open', priority: 'high', openedAt: 'yesterday' }, 'n8n', t), /not a valid date/);
  assert.throws(() => s.addRecord('clients', { id: 'x', name: 'n', divisionId: 'atlantis', stage: 'lead', valueZar: 1 }, 'n8n', t), /Unknown division/);
  assert.throws(() => s.addRecord('clients', { id: 'x', name: 'n', divisionId: 'all', stage: 'lead', valueZar: 1 }, 'n8n', t), /one division/);
  assert.throws(() => s.addRecord('clients', { id: 'x', name: 'n', divisionId: 'meat', stage: 'lead' }, 'n8n', t), /missing valueZar/);
  assert.throws(() => s.addRecord('payments', {}, 'n8n', t), /Unknown entity/);
});

test('record intake is refused without the feed token', () => {
  const s = store();
  assert.throws(() => s.addRecord('clients', { id: 'x', name: 'n', divisionId: 'meat', stage: 'lead', valueZar: 1 }, 'mallory'), /feed token/);
  assert.throws(() => store({ feedToken: '' }).addRecord('clients', { id: 'x', name: 'n', divisionId: 'meat', stage: 'lead', valueZar: 1 }, 'n8n', { token: '' }), /feed token/);
});

test('budget and proposal rows stay out of the revenue and expense chart', () => {
  const s = store();
  const t = { token: FEED };
  s.addRecord('financial', { id: 'f1', divisionId: 'meat', type: 'revenue', amountZar: 1000, date: '2026-12-01', status: 'recorded' }, 'n8n', t);
  s.addRecord('financial', { id: 'f2', divisionId: 'meat', type: 'proposal', amountZar: 5000, date: '2026-11-01', status: 'proposed' }, 'n8n', t);
  const m = s.department('finance', 'meat').metrics.find((x) => x.id === 'fin.ledger-net');
  assert.equal(m.value, 1000);
  assert.deepEqual(m.series.map((p) => p.label), ['2026-12']);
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
  assert.throws(() => tr.add({ text: 'x', status: 'made-up' }), /status must be/);
  assert.equal(tr.add({ agent: 'bad agent<script>', text: 'a\nb' }).agent, 'badagentscript');
});
