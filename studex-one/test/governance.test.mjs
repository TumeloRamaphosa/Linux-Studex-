import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AuditLog } from '../lib/audit.js';
import { ApprovalQueue } from '../lib/approvals.js';
import { FOUNDER, OPENCLAW } from './helpers.mjs';

function queue(now = new Date('2026-12-15T08:00:00Z')) {
  const clock = { t: now };
  const audit = new AuditLog({ clock: () => clock.t.toISOString() });
  return { q: new ApprovalQueue({ audit, founderToken: FOUNDER, openclawToken: OPENCLAW, clock: () => clock.t }), audit, clock };
}

test('OpenClaw cannot execute anything that the founder has not approved', () => {
  const { q } = queue();
  const a = q.request({ action: 'deploy', target: 'preview', requestedBy: 'rumo' });
  assert.throws(() => q.authorizeExecution(a.id, { agent: 'openclaw', openclawToken: OPENCLAW }), /Not approved/);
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
  assert.throws(() => q.authorizeExecution(a.id, { agent: 'toro', openclawToken: OPENCLAW }), /Only OpenClaw/);
  const b = q.request({ action: 'publish', requestedBy: 'bloop' });
  q.decide(b.id, { approve: true, founderToken: FOUNDER });
  clock.t = new Date('2026-12-16T09:00:00Z');
  assert.throws(() => q.authorizeExecution(b.id, { agent: 'openclaw', openclawToken: OPENCLAW }), /expired/);
  clock.t = new Date('2026-12-15T09:00:00Z');
  assert.equal(q.authorizeExecution(a.id, { agent: 'openclaw', openclawToken: OPENCLAW }).status, 'executed');
  assert.throws(() => q.authorizeExecution(a.id, { agent: 'openclaw', openclawToken: OPENCLAW }), /executed/);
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

test('saying "I am OpenClaw" without the OpenClaw token executes nothing', () => {
  const { q } = queue();
  const a = q.request({ action: 'deploy', requestedBy: 'rumo' });
  q.decide(a.id, { approve: true, founderToken: FOUNDER });
  assert.throws(() => q.authorizeExecution(a.id, { agent: 'openclaw' }), /Only OpenClaw/);
  assert.throws(() => q.authorizeExecution(a.id, { agent: 'openclaw', openclawToken: 'guess' }), /Only OpenClaw/);
  assert.equal(q.get(a.id).status, 'approved', 'the one-time approval is not used up');
});

test('a half-written log line does not stop the server, and the audit says it is broken', async () => {
  const { mkdtempSync, writeFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dir = mkdtempSync(join(tmpdir(), 'one-'));
  const good = new AuditLog({ file: join(dir, 'audit.jsonl') });
  good.record('rumo', 'x');
  writeFileSync(join(dir, 'audit.jsonl'), '{"seq":1,"broken', { flag: 'a' });
  const reloaded = new AuditLog({ file: join(dir, 'audit.jsonl') });
  assert.equal(reloaded.verify().ok, false);
  assert.equal(reloaded.verify().loadErrors, 1);
});

test('with an audit key, a rewritten chain without the key fails', () => {
  process.env.STUDEX_AUDIT_KEY = 'k1';
  const audit = new AuditLog();
  audit.record('rumo', 'a');
  audit.record('bloop', 'b');
  assert.equal(audit.verify().ok, true);
  process.env.STUDEX_AUDIT_KEY = 'other';
  assert.equal(audit.verify().ok, false);
  delete process.env.STUDEX_AUDIT_KEY;
});
