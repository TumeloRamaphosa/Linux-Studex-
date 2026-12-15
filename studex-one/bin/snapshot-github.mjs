#!/usr/bin/env node
// Refreshes data/public/github-snapshot.json from the GitHub API with the gh CLI (read-only).
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT } from '../lib/sources.js';

const repo = process.env.STUDEX_REPO || 'TumeloRamaphosa/Linux-Studex-';
const api = (p) => JSON.parse(execFileSync('gh', ['api', p], { encoding: 'utf8' }));
const open = api(`repos/${repo}/pulls?state=open&per_page=100`);
const closed = api(`repos/${repo}/pulls?state=closed&per_page=100`);
const now = new Date();
const ageDays = (p) => (now - new Date(p.created_at)) / 864e5;
const category = (p) => (/skills-(update|library)/.test(p.head.ref) ? 'skills-library' : 'product');
const snapshot = {
  repo,
  retrievedAt: now.toISOString(),
  source: `GitHub REST API, repos/${repo}/pulls (read-only)`,
  openPrs: open.length,
  draftPrs: open.filter((p) => p.draft).length,
  openOlderThan14Days: open.filter((p) => ageDays(p) > 14).length,
  oldestOpenDays: open.length ? Math.round(Math.max(...open.map(ageDays))) : 0,
  openByCategory: open.reduce((a, p) => ((a[category(p)] = (a[category(p)] || 0) + 1), a), {}),
  closedPrs: closed.length,
  mergedPrs: closed.filter((p) => p.merged_at).length,
};
writeFileSync(path.join(ROOT, 'data', 'public', 'github-snapshot.json'), JSON.stringify(snapshot, null, 2) + '\n');
console.log(snapshot);
