// Framework-free HTTP handler for the Studex One API. Works as Express middleware
// (mounted at /api/one) and inside bin/serve.mjs. No dependencies.
import { GATED_ACTIONS } from '../lib/approvals.js';

const send = (res, status, body) => {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
};

async function readBody(req) {
  if (req.body !== undefined) return req.body;
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > 256 * 1024) throw Object.assign(new Error('Body too large'), { status: 413 });
    chunks.push(c);
  }
  if (!chunks.length) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw Object.assign(new Error('Body must be JSON'), { status: 400 });
  }
}

async function readObject(req) {
  const b = await readBody(req);
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw Object.assign(new Error('Body must be a JSON object'), { status: 400 });
  return b;
}

export function createHandler(store) {
  return async function studexOne(req, res, next) {
    const url = new URL(req.url, 'http://local');
    const parts = url.pathname.replace(/\/+$/, '').split('/').filter(Boolean);
    const n = parts.length;
    const division = url.searchParams.get('division') || 'all';
    const actor = String(req.headers['x-agent'] || 'console').slice(0, 40);
    try {
      const m = req.method;
      if (m === 'GET' && parts.length === 0) return send(res, 200, { name: 'Studex One API', endpoints: ['/health', '/meta', '/overview', '/departments/:id', '/workflows', '/approvals', '/audit', '/audit/verify', '/tracker', '/tracker/summary', '/records/:entity'] });
      if (m === 'GET' && n === 1 && parts[0] === 'health') return send(res, 200, { ok: true, privateSnapshot: store.hasPrivate(), audit: store.audit.verify() });
      if (m === 'GET' && n === 1 && parts[0] === 'meta') return send(res, 200, store.meta());
      if (m === 'GET' && n === 1 && parts[0] === 'overview') return send(res, 200, store.overview(division));
      if (m === 'GET' && n === 2 && parts[0] === 'departments') return send(res, 200, store.department(parts[1], division));
      if (m === 'GET' && n === 2 && parts[0] === 'workflows') return send(res, 200, store.workflowExport(parts[1]));
      if (m === 'GET' && n === 1 && parts[0] === 'workflows') return send(res, 200, { workflows: store.workflows });
      if (m === 'GET' && n === 2 && parts[0] === 'audit' && parts[1] === 'verify') return send(res, 200, store.audit.verify());
      if (m === 'GET' && n === 1 && parts[0] === 'audit') return send(res, 200, { events: store.audit.list(Number(url.searchParams.get('limit')) || 100) });
      if (m === 'GET' && n === 2 && parts[0] === 'tracker' && parts[1] === 'summary') return send(res, 200, store.tracker.summary(Number(url.searchParams.get('minutes')) || 10));
      if (m === 'GET' && n === 1 && parts[0] === 'tracker') return send(res, 200, { entries: store.tracker.entries.slice(-200) });
      if (m === 'GET' && n === 1 && parts[0] === 'approvals') {
        const status = url.searchParams.get('status');
        const items = store.approvals.list().filter((a) => !status || a.status === status);
        return send(res, 200, { gatedActions: GATED_ACTIONS, items });
      }
      if (m === 'POST' && n === 1 && parts[0] === 'approvals') {
        const b = await readObject(req);
        return send(res, 201, store.approvals.request({ action: b.action, target: b.target, requestedBy: b.requestedBy || actor }));
      }
      if (m === 'POST' && n === 3 && parts[0] === 'approvals' && parts[2] === 'decision') {
        const b = await readObject(req);
        return send(res, 200, store.approvals.decide(parts[1], { approve: b.approve === true, founderToken: req.headers['x-founder-token'], actor }));
      }
      if (m === 'POST' && n === 3 && parts[0] === 'approvals' && parts[2] === 'execute') {
        return send(res, 200, store.approvals.authorizeExecution(parts[1], { agent: actor, openclawToken: req.headers['x-openclaw-token'] }));
      }
      if (m === 'POST' && n === 1 && parts[0] === 'tracker') {
        const b = await readObject(req);
        const e = store.tracker.add({ agent: b.agent || actor, status: b.status, text: b.text, machine: b.machine });
        store.audit.record(e.agent, 'tracker.entry', { status: e.status });
        return send(res, 201, e);
      }
      if (m === 'POST' && n === 2 && parts[0] === 'records') {
        const b = await readObject(req);
        return send(res, 201, store.addRecord(parts[1], b, actor, { token: req.headers['x-feed-token'] }));
      }
      if (next) return next();
      return send(res, 404, { error: 'Not found' });
    } catch (e) {
      return send(res, e.status || 500, { error: e.message });
    }
  };
}
