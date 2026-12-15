// Factory Tracker: short, dated progress entries. Stored as JSON lines and
// rendered to markdown for the repo / Obsidian vault.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export class FactoryTracker {
  constructor({ file = null, clock = () => new Date().toISOString() } = {}) {
    this.file = file;
    this.clock = clock;
    this.entries = file && existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
  }

  add({ agent = 'hermes', status = 'progress', text }) {
    if (!text || typeof text !== 'string') throw Object.assign(new Error('text is required'), { status: 400 });
    const e = { at: this.clock(), agent, status, text: text.slice(0, 500) };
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
