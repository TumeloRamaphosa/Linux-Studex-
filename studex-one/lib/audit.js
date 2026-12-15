// Append-only, hash-chained audit trail. Each event commits to the previous one,
// so editing or deleting any past event breaks verify().
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const GENESIS = '0'.repeat(64);
const digest = (e) => createHash('sha256').update(JSON.stringify([e.seq, e.at, e.actor, e.action, e.detail || {}, e.prevHash])).digest('hex');

export class AuditLog {
  constructor({ file = null, clock = () => new Date().toISOString() } = {}) {
    this.file = file;
    this.clock = clock;
    this.events = [];
    if (file && existsSync(file)) {
      this.events = readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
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
