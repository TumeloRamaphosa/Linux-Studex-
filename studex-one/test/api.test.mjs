import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from '../bin/serve.mjs';
import { FEED, FOUNDER, OPENCLAW, store } from './helpers.mjs';

test('HTTP API: views, approval flow and audit over the wire', async (t) => {
  const server = await startServer({ port: 0, store: store() });
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}/api/one`;
  const j = async (p, opts = {}) => {
    const r = await fetch(base + p, { ...opts, headers: { 'content-type': 'application/json', ...(opts.headers || {}) } });
    return { status: r.status, body: await r.json() };
  };
  assert.equal((await j('/health')).body.ok, true);
  const meta = (await j('/meta')).body;
  assert.equal(meta.departments.length, 8);
  assert.equal((await j('/overview?division=coffee')).body.departments.length, 8);
  assert.equal((await j('/departments/nope')).status, 404);
  assert.equal((await j('/departments/sales?division=atlantis')).status, 400);
  assert.equal((await j('/workflows/one-approval-gate')).body.active, false);

  const req = (await j('/approvals', { method: 'POST', body: JSON.stringify({ action: 'deploy', target: 'preview', requestedBy: 'rumo' }) })).body;
  assert.equal((await j(`/approvals/${req.id}/execute`, { method: 'POST', headers: { 'x-agent': 'openclaw', 'x-openclaw-token': OPENCLAW } })).status, 409);
  assert.equal((await j(`/approvals/${req.id}/decision`, { method: 'POST', headers: { 'x-agent': 'hermes' }, body: JSON.stringify({ approve: true }) })).status, 403);
  assert.equal((await j(`/approvals/${req.id}/decision`, { method: 'POST', headers: { 'x-founder-token': FOUNDER }, body: JSON.stringify({ approve: true }) })).body.status, 'approved');
  assert.equal((await j(`/approvals/${req.id}/execute`, { method: 'POST', headers: { 'x-agent': 'toro', 'x-openclaw-token': OPENCLAW } })).status, 403);
  assert.equal((await j(`/approvals/${req.id}/execute`, { method: 'POST', headers: { 'x-agent': 'openclaw' } })).status, 403, 'spoofed header, no token');
  assert.equal((await j(`/approvals/${req.id}/execute`, { method: 'POST', headers: { 'x-agent': 'openclaw', 'x-openclaw-token': OPENCLAW } })).body.status, 'executed');
  assert.equal((await j(`/approvals/${req.id}/decision/extra`, { method: 'POST', body: '{}' })).status, 404);
  assert.equal((await j('/approvals', { method: 'POST', body: 'null' })).status, 400);
  assert.equal((await j('/records/clients', { method: 'POST', body: JSON.stringify({ id: 'c', name: 'n', divisionId: 'meat', stage: 'lead', valueZar: 5 }) })).status, 403);
  assert.equal((await j('/records/clients', { method: 'POST', headers: { 'x-feed-token': FEED }, body: JSON.stringify({ id: 'c', name: 'n', divisionId: 'meat', stage: 'lead', valueZar: 5 }) })).status, 201);

  assert.equal((await j('/tracker', { method: 'POST', body: JSON.stringify({ agent: 'zuzu', status: 'progress', text: 'api test' }) })).status, 201);
  assert.equal((await j('/tracker/summary?minutes=10')).body.count, 1);
  assert.equal((await j('/records/tickets', { method: 'POST', body: '{bad json' })).status, 400);
  const v = (await j('/audit/verify')).body;
  assert.equal(v.ok, true);
  assert.ok(v.length >= 6);
  const raw = async (p) => (await fetch(`http://127.0.0.1:${server.address().port}${p}`)).status;
  assert.equal(await raw('/%'), 400, 'malformed URL does not crash the server');
  assert.equal(await raw('/..%2f..%2fdata%2fprivate%2fsource-snapshot.json'), 403);
  assert.equal(await raw('/'), 200, 'server still up');
});
