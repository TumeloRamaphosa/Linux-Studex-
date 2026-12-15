#!/usr/bin/env node
// Builds data/public/source-aggregates.json (counts only) from the private snapshot.
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { aggregate, loadPrivateSnapshot, ROOT } from '../lib/sources.js';

const dir = process.argv[2] ? path.resolve(process.argv[2]) : undefined;
const snap = loadPrivateSnapshot(dir);
if (!snap) {
  console.error('No private snapshot found (data/private/source-snapshot.json). Nothing to build.');
  process.exit(1);
}
const out = path.join(ROOT, 'data', 'public', 'source-aggregates.json');
writeFileSync(out, JSON.stringify(aggregate(snap), null, 2) + '\n');
console.log(`Wrote ${path.relative(process.cwd(), out)}`);
