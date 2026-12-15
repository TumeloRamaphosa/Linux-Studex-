#!/usr/bin/env node
// Runs the test suite and saves the result as evidence (evidence/test-results.json and test-output.txt).
import { spawnSync } from 'node:child_process';
import { readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT } from '../lib/sources.js';

const files = readdirSync(path.join(ROOT, 'test')).filter((f) => f.endsWith('.test.mjs')).map((f) => path.join('test', f));
const r = spawnSync(process.execPath, ['--test', '--test-reporter=tap', ...files], { cwd: ROOT, encoding: 'utf8', env: { ...process.env } });
const out = r.stdout + r.stderr;
const n = (k) => Number((out.match(new RegExp(`^# ${k} (\\d+)`, 'm')) || [])[1] || 0);
const result = {
  ranAt: new Date().toISOString(), node: process.version,
  dataMode: process.env.STUDEX_ONE_PUBLIC_ONLY === '1' ? 'public-only' : 'with private snapshot',
  total: n('tests'), pass: n('pass'), fail: n('fail'), skipped: n('skipped'),
  tests: [...out.matchAll(/^(not ok|ok) \d+ - (.+)$/gm)].map((m) => ({ name: m[2], ok: m[1] === 'ok' })),
};
writeFileSync(path.join(ROOT, 'evidence', 'test-results.json'), JSON.stringify(result, null, 2) + '\n');
writeFileSync(path.join(ROOT, 'evidence', 'test-output.txt'), out);
console.log(`${result.pass}/${result.total} passed, ${result.fail} failed, ${result.skipped} skipped (${result.dataMode})`);
process.exit(r.status);
