#!/usr/bin/env node
// Takes evidence screenshots at desktop, tablet and Samsung Fold sizes and checks each page:
// no console errors, no sideways scroll, synthetic labels visible. Uses public-safe data only.
//   npx playwright install chromium   (once)
//   STUDEX_ONE_PUBLIC_ONLY=1 node bin/screenshots.mjs
// CHROME_PATH and PLAYWRIGHT_MODULE can point at an existing Chromium / playwright install.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT } from '../lib/sources.js';
import { createStore } from '../lib/store.js';
import { startServer } from './serve.mjs';

process.env.STUDEX_ONE_PUBLIC_ONLY = '1';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const out = path.join(ROOT, 'evidence', 'screenshots');
mkdirSync(out, { recursive: true });

const store = createStore({ founderToken: 'local-test-founder-token-not-real' });
// A short, clearly local test run so the governance screens have something to show.
const req = store.approvals.request({ action: 'deploy', target: 'Studex One preview (local test)', requestedBy: 'rumo' });
try { store.approvals.authorizeExecution(req.id, { agent: 'openclaw' }); } catch {}
store.approvals.request({ action: 'publish', target: 'Weekly content plan (local test)', requestedBy: 'bloop' });
store.tracker.add({ agent: 'zuzu', status: 'progress', text: 'Screenshot run started (local test)' });

const server = await startServer({ port: 0, store });
const base = `http://127.0.0.1:${server.address().port}`;
const launchArgs = process.env.CHROME_ARGS ? JSON.parse(process.env.CHROME_ARGS) : [];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: launchArgs, headless: true });

const viewports = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'tablet', width: 1024, height: 1366 },
  { name: 'fold-open', width: 882, height: 1104 },
  { name: 'fold-cover', width: 344, height: 882 },
];
const departments = store.departments.map((d) => d.id);
const shots = [
  ...viewports.map((v) => ({ v, dept: 'executive', division: 'all' })),
  ...departments.filter((d) => d !== 'executive').map((dept) => ({ v: viewports[0], dept, division: 'all' })),
  { v: viewports[0], dept: 'engineering', division: 'meat' },
  { v: viewports[3], dept: 'governance', division: 'all' },
  { v: viewports[1], dept: 'sales', division: 'coffee' },
  { v: viewports[2], dept: 'people', division: 'all' },
];

const results = [];
for (const s of shots) {
  const page = await browser.newPage({ viewport: { width: s.v.width, height: s.v.height }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${base}/#/${s.dept}?division=${s.division}`);
  await page.waitForSelector(`body[data-ready="${s.dept}"]`, { timeout: 15000 });
  await page.waitForTimeout(300);
  const check = await page.evaluate(async ([dept, division]) => {
    // Ask the API independently which metrics are synthetic, then compare with what is on screen.
    const v = await (await fetch(`/api/one/departments/${dept}?division=${division}`)).json();
    const expected = v.metrics.filter((m) => m.provenance.kind === 'synthetic').map((m) => m.label);
    const cards = [...document.querySelectorAll('.card[data-i]')];
    const shown = cards.filter((c) => c.querySelector('.chip.synthetic') && /Synthetic test data/.test(c.textContent)).map((c) => c.querySelector('h3').textContent);
    return {
      overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
      cards: cards.length,
      syntheticExpected: expected.length,
      syntheticUnlabelled: expected.filter((l) => !shown.includes(l)).length,
      everyMetricShown: cards.length === v.metrics.length,
      rail: document.querySelectorAll('#rail a').length,
    };
  }, [s.dept, s.division]);
  const file = `${s.v.name}-${s.dept}-${s.division}.png`;
  await page.screenshot({ path: path.join(out, file), fullPage: true });
  results.push({ file, viewport: `${s.v.width}x${s.v.height}`, dept: s.dept, division: s.division, errors, ...check, pass: !errors.length && !check.overflowX && check.rail === 8 && check.syntheticUnlabelled === 0 && check.everyMetricShown });
  await page.close();
}
await browser.close();
server.close();
const summary = { ranAt: new Date().toISOString(), dataMode: 'public-only (no private snapshot)', total: results.length, pass: results.filter((r) => r.pass).length, results };
writeFileSync(path.join(ROOT, 'evidence', 'screenshot-checks.json'), JSON.stringify(summary, null, 2) + '\n');
console.log(`${summary.pass}/${summary.total} screenshot checks passed`);
for (const r of results.filter((x) => !x.pass)) console.log('FAIL', r);
process.exit(summary.pass === summary.total ? 0 : 1);
