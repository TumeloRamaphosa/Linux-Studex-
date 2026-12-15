#!/usr/bin/env node
// Factory Tracker CLI.
//   node bin/tracker.mjs add <agent> <status> "<text>"   add an entry (logs/tracker.jsonl)
//   node bin/tracker.mjs render                          write docs/studex-one/FACTORY-TRACKER.md
import path from 'node:path';
import { ROOT } from '../lib/sources.js';
import { FactoryTracker } from '../lib/tracker.js';

const tracker = new FactoryTracker({ file: path.join(ROOT, 'logs', 'tracker.jsonl') });
const [cmd, agent, status, ...text] = process.argv.slice(2);
if (cmd === 'add') console.log(tracker.add({ agent, status, text: text.join(' ') }));
else if (cmd === 'render') {
  const file = path.join(ROOT, '..', 'docs', 'studex-one', 'FACTORY-TRACKER.md');
  tracker.writeMarkdown(file);
  console.log(`Wrote ${file} (${tracker.entries.length} entries)`);
} else {
  console.log('usage: tracker.mjs add <agent> <status> "<text>" | render');
  process.exit(1);
}
