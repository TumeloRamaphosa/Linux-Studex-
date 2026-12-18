// Factory Tracker: short, dated progress entries. Stored as JSON lines and
// rendered to markdown for the repo / Obsidian vault.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export const TRACKER_STATUS = ['progress', 'done', 'waiting', 'blocked', 'alert', 'shipped'];

export class FactoryTracker {
  constructor({ file = null, clock = () => new Date().toISOString() } = {}) {
    this.file = file;
    this.clock = clock;
    this.entries = [];
    if (file && existsSync(file)) {
      for (const l of readFileSync(file, 'utf8').split('\n').filter(Boolean)) {
        try { this.entries.push(JSON.parse(l)); } catch { /* skip a half-written line */ }
      }
    }
  }

  add({ agent = 'hermes', status = 'progress', text, machine }) {
    if (!text || typeof text !== 'string') throw Object.assign(new Error('text is required'), { status: 400 });
    if (!TRACKER_STATUS.includes(status)) throw Object.assign(new Error(`status must be one of ${TRACKER_STATUS.join(', ')}`), { status: 400 });
    const e = { at: this.clock(), agent: String(agent).replace(/[^a-z0-9-]/gi, '').slice(0, 24) || 'unknown', status, text: text.replace(/[\r\n]+/g, ' ').slice(0, 500) };
    // Optional: which machine the agent reported from, so fleet views can join heartbeats to VMs.
    const host = machine ? String(machine).toLowerCase().replace(/[^a-z0-9.-]/g, '').slice(0, 63) : '';
    if (host) e.machine = host;
    this.entries.push(e);
    if (this.file) {
      mkdirSync(path.dirname(this.file), { recursive: true });
      appendFileSync(this.file, JSON.stringify(e) + '\n');
    }
    return e;
  }

  // Ten-minute summary used by the n8n tracker workflow.
  summary(sinceMinutes = 10, now = new Date()) {
    const since = new Date(now.getTime() - sinceMinutes * 60e3);
    const recent = this.entries.filter((e) => new Date(e.at) >= since);
    return { windowMinutes: sinceMinutes, count: recent.length, entries: recent, last: this.entries.at(-1) || null };
  }

  toMarkdown(title = 'Studex One Factory Tracker') {
    const rows = this.entries.map((e) => `| ${e.at.replace('T', ' ').slice(0, 16)} | ${e.agent} | ${e.status} | ${e.text.replace(/\|/g, '/')} |`);
    return `---\ntags: [studex-one, factory-tracker]\n---\n# ${title}\n\nTimes are UTC. Newest at the bottom.\n\n| When | Agent | Status | Entry |\n|---|---|---|---|\n${rows.join('\n')}\n`;
  }

  writeMarkdown(file) {
    writeFileSync(file, this.toMarkdown());
  }
}
