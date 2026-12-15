// Append-only, hash-chained audit trail. Each event commits to the previous one,
// so editing or deleting any past event breaks verify().
import { createHash, createHmac } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const GENESIS = '0'.repeat(64);
// With STUDEX_AUDIT_KEY set, each hash is an HMAC, so someone who can edit the log file cannot
// recompute a valid chain. Without it the chain still catches partial edits, deletions and reordering.
const digest = (e, key = process.env.STUDEX_AUDIT_KEY) => {
  const body = JSON.stringify([e.seq, e.at, e.actor, e.action, e.detail || {}, e.prevHash]);
  return (key ? createHmac('sha256', key) : createHash('sha256')).update(body).digest('hex');
};

export class AuditLog {
  constructor({ file = null, clock = () => new Date().toISOString() } = {}) {
    this.file = file;
    this.clock = clock;
    this.events = [];
    this.loadErrors = 0;
    if (file && existsSync(file)) {
      for (const l of readFileSync(file, 'utf8').split('\n').filter(Boolean)) {
        try { this.events.push(JSON.parse(l)); } catch { this.loadErrors++; }
      }
    }
  }

  record(actor, action, detail = {}) {
    if (!actor || !action) throw new Error('audit: actor and action are required');
    const prev = this.events.at(-1);
    const e = { seq: this.events.length, at: this.clock(), actor, action, detail, prevHash: prev ? prev.hash : GENESIS };
    e.hash = digest(e);
    this.events.push(Object.freeze(e));
    if (this.file) {
      mkdirSync(path.dirname(this.file), { recursive: true });
      appendFileSync(this.file, JSON.stringify(e) + '\n');
    }
    return e;
  }

  verify(events = this.events) {
    if (events === this.events && this.loadErrors) return { ok: false, brokenAt: -1, length: events.length, loadErrors: this.loadErrors };
    let prevHash = GENESIS;
    for (const [i, e] of events.entries()) {
      if (e.seq !== i || e.prevHash !== prevHash || digest(e) !== e.hash) return { ok: false, brokenAt: i, length: events.length };
      prevHash = e.hash;
    }
    return { ok: true, length: events.length };
  }

  list(limit = 100) {
    return this.events.slice(-limit).reverse();
  }
}
