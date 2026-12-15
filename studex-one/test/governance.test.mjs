import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AuditLog } from '../lib/audit.js';
import { ApprovalQueue } from '../lib/approvals.js';
import { FOUNDER } from './helpers.mjs';

function queue(now = new Date('2026-12-15T08:00:00Z')) {
  const clock = { t: now };
  const audit = new AuditLog({ clock: () => clock.t.toISOString() });
  return { q: new ApprovalQueue({ audit, founderToken: FOUNDER, clock: () => clock.t }), audit, clock };
}

test('OpenClaw cannot execute anything that the founder has not approved', () => {
  const { q } = queue();
  const a = q.request({ action: 'deploy', target: 'preview', requestedBy: 'rumo' });
  assert.throws(() => q.authorizeExecution(a.id, { agent: 'openclaw' }), /Not approved/);
});

test('agents cannot approve, even with a guessed token', () => {
  const { q } = queue();
  const a = q.request({ action: 'publish', target: 'post', requestedBy: 'bloop' });
  assert.throws(() => q.decide(a.id, { approve: true, founderToken: 'guess', actor: 'hermes' }), /Only the founder/);
  assert.throws(() => q.decide(a.id, { approve: true, founderToken: undefined, actor: 'openclaw' }), /Only the founder/);
  assert.equal(q.get(a.id).status, 'pending');
});

test('with no founder token configured, nobody can approve', () => {
  const audit = new AuditLog();
  const q = new ApprovalQueue({ audit, founderToken: '' });
  const a = q.request({ action: 'deploy', requestedBy: 'rumo' });
  assert.throws(() => q.decide(a.id, { approve: true, founderToken: '' }), /Only the founder/);
});

test('founder approval lets only OpenClaw execute, once, before expiry', () => {
  const { q, clock } = queue();
  const a = q.request({ action: 'deploy', target: 'preview', requestedBy: 'rumo' });
  q.decide(a.id, { approve: true, founderToken: FOUNDER });
  assert.throws(() => q.authorizeExecution(a.id, { agent: 'toro' }), /Only OpenClaw/);
  const b = q.request({ action: 'publish', requestedBy: 'bloop' });
  q.decide(b.id, { approve: true, founderToken: FOUNDER });
  clock.t = new Date('2026-12-16T09:00:00Z');
  assert.throws(() => q.authorizeExecution(b.id, { agent: 'openclaw' }), /expired/);
  clock.t = new Date('2026-12-15T09:00:00Z');
  assert.equal(q.authorizeExecution(a.id, { agent: 'openclaw' }).status, 'executed');
  assert.throws(() => q.authorizeExecution(a.id, { agent: 'openclaw' }), /executed/);
});

test('unknown actions and requesters are refused', () => {
  const { q } = queue();
  assert.throws(() => q.request({ action: 'make-coffee', requestedBy: 'rumo' }), /Unknown gated action/);
  assert.throws(() => q.request({ action: 'deploy', requestedBy: 'mallory' }), /Unknown requester/);
});

test('the audit trail detects edits, deletions and reordering', () => {
  const { q, audit } = queue();
  const a = q.request({ action: 'deploy', requestedBy: 'rumo' });
  q.decide(a.id, { approve: false, founderToken: FOUNDER });
  q.request({ action: 'publish', requestedBy: 'bloop' });
  assert.deepEqual(audit.verify(), { ok: true, length: 3 });
  const copy = audit.events.map((e) => ({ ...e }));
  copy[1].actor = 'hermes';
  assert.equal(audit.verify(copy).ok, false);
  assert.equal(audit.verify([audit.events[0], audit.events[2]]).ok, false);
  assert.equal(audit.verify([...audit.events].reverse()).ok, false);
});
