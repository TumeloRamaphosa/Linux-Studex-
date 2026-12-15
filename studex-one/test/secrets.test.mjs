import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { ROOT } from '../lib/sources.js';

const PATTERNS = [/sk-[A-Za-z0-9_-]{20,}/, /sk-ant-[A-Za-z0-9_-]{10,}/, /gh[pousr]_[A-Za-z0-9]{30,}/, /AKIA[0-9A-Z]{16}/, /xox[baprs]-[A-Za-z0-9-]{10,}/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/, /ntn_[A-Za-z0-9]{20,}/, /secret_[A-Za-z0-9]{30,}/, /AIza[0-9A-Za-z_-]{35}/];

test('no API keys or tokens anywhere in Studex One or its docs', () => {
  const files = [];
  const walk = (d) => readdirSync(d).forEach((f) => {
    const full = path.join(d, f);
    if (/node_modules|private|screenshots/.test(full)) return;
    statSync(full).isDirectory() ? walk(full) : files.push(full);
  });
  walk(ROOT);
  walk(path.join(ROOT, '..', 'docs', 'studex-one'));
  for (const f of files) {
    const body = readFileSync(f, 'utf8');
    for (const p of PATTERNS) assert.doesNotMatch(body, p, path.relative(ROOT, f));
  }
});
