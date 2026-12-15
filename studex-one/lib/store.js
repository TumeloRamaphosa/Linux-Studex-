// Studex One store: assembles divisions, departments, agents, workflows, source
// aggregates, real records posted by feeds, and synthetic test data, then answers
// department and overview questions for a chosen division.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { AuditLog } from './audit.js';
import { ApprovalQueue } from './approvals.js';
import { buildMetrics, provenanceSummary } from './metrics.js';
import { divisionFor, loadSources, readJson, ROOT } from './sources.js';
import { generateSynthetic, SYNTHETIC_SOURCE } from './synthetic.js';
import { FactoryTracker } from './tracker.js';
import { assertValid } from './validate.js';
import { tokenMatches } from './approvals.js';

const ENTITY = { tickets: 'ticket', clients: 'client', financial: 'financialRecord' };

export function createStore({ logDir = null, founderToken, openclawToken, feedToken = process.env.STUDEX_FEED_TOKEN || '', includePrivate = true, liveAgents = null, clock } = {}) {
  const divisions = readJson('data/public/divisions.json').divisions.map((d) => ({ ...d, provenance: readJson('data/public/divisions.json').provenance }));
  const deptFile = readJson('data/public/departments.json');
  const departments = deptFile.departments.map((d) => ({ ...d, provenance: deptFile.provenance })).sort((a, b) => a.order - b.order);
  const agentFile = readJson('data/public/agents.json');
  const agents = agentFile.agents.map((a) => ({ ...a, provenance: agentFile.provenance }));
  const workflows = readJson('n8n/library.json').workflows;
  const sources = loadSources({ includePrivate });
  const synthetic = generateSynthetic(divisions.map((d) => d.id));
  const testsFile = path.join(ROOT, 'evidence', 'test-results.json');
  const tests = existsSync(testsFile) ? JSON.parse(readFileSync(testsFile, 'utf8')) : null;

  const audit = new AuditLog({ file: logDir && path.join(logDir, 'audit.jsonl'), clock: clock && (() => clock().toISOString()) });
  const approvals = new ApprovalQueue({ audit, founderToken, openclawToken, clock });
  const tracker = new FactoryTracker({ file: logDir && path.join(logDir, 'tracker.jsonl'), clock: clock && (() => clock().toISOString()) });
  const records = { tickets: [], clients: [], financial: [] };

  for (const d of divisions) assertValid(d, 'division', `division ${d.id}`);
  for (const d of departments) assertValid(d, 'department', `department ${d.id}`);
  for (const a of agents) assertValid(a, 'agent', `agent ${a.id}`);
  for (const w of workflows) assertValid(w, 'workflow', `workflow ${w.id}`);

  // Real records replace synthetic ones entity by entity, as soon as a feed posts any.
  function datasets() {
    const pick = (real, syn, prov) => (real.length ? { rows: real, prov: { kind: 'source', source: `Posted to /api/one/records/${prov}`, retrievedAt: real.at(-1).provenance.retrievedAt } } : { rows: syn, prov: { kind: 'synthetic', source: SYNTHETIC_SOURCE, note: 'SYNTHETIC test data' } });
    const c = pick(records.clients, synthetic.clients, 'clients');
    const t = pick(records.tickets, synthetic.tickets, 'tickets');
    const l = pick(records.financial, synthetic.ledger, 'financial');
    return {
      clients: c.rows, tickets: t.rows, ledger: l.rows, content: synthetic.content,
      prov: { clients: c.prov, tickets: t.prov, ledger: l.prov, content: { kind: 'synthetic', source: SYNTHETIC_SOURCE, note: 'SYNTHETIC test data' } },
    };
  }

  function context() {
    return {
      ...sources, divisions, agents, workflows, approvals, audit, tests,
      synthetic: datasets(), live: liveAgents ? liveAgents() : null, divisionFor,
    };
  }

  function checkDivision(division) {
    if (division !== 'all' && !divisions.some((d) => d.id === division)) throw Object.assign(new Error(`Unknown division: ${division}`), { status: 400 });
  }

  function department(id, division = 'all') {
    checkDivision(division);
    const dept = departments.find((d) => d.id === id);
    if (!dept) throw Object.assign(new Error(`Unknown department: ${id}`), { status: 404 });
    const all = buildMetrics(context(), division);
    const metrics = dept.metrics.map((mid) => all[mid]).filter(Boolean);
    if (id === 'engineering' && all['eng.tests']) metrics.push(all['eng.tests']);
    return {
      department: dept, division, metrics, provenance: provenanceSummary(metrics),
      agents: agents.filter((a) => a.departments.includes(id)),
      workflows: workflows.filter((w) => w.departmentId === id),
    };
  }

  function overview(division = 'all') {
    checkDivision(division);
    return {
      division,
      departments: departments.map((d) => {
        const v = department(d.id, division);
        const lead = v.metrics[0];
        return { id: d.id, name: d.name, headline: `${lead.label}: ${lead.format === 'zar' && typeof lead.value === 'number' ? 'R' + lead.value.toLocaleString('en-ZA') : lead.value ?? 'not connected'}${lead.provenance.kind === 'synthetic' ? ' (SYNTHETIC)' : ''}`, provenance: v.provenance, metricCount: v.metrics.length };
      }),
    };
  }

  // Real feeds post records with the feed token (STUDEX_FEED_TOKEN). With no token configured, intake is off.
  function addRecord(entity, body, actor = 'api', { token, trusted = false } = {}) {
    const def = ENTITY[entity];
    if (!def) throw Object.assign(new Error(`Unknown entity: ${entity}`), { status: 404 });
    if (!trusted && !tokenMatches(feedToken, token)) throw Object.assign(new Error('Record intake needs the feed token.'), { status: 403 });
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw Object.assign(new Error('Record must be a JSON object'), { status: 400 });
    if (body.divisionId === 'all') throw Object.assign(new Error('A record belongs to one division, not "all"'), { status: 400 });
    const rec = { ...body, provenance: { kind: 'source', source: `intake via /api/one/records/${entity} (${actor})`, retrievedAt: new Date().toISOString() } };
    try {
      assertValid(rec, def);
    } catch (e) {
      throw Object.assign(e, { status: 400 });
    }
    checkDivision(rec.divisionId);
    records[entity].push(rec);
    audit.record(actor, `record.${entity}.added`, { id: rec.id, divisionId: rec.divisionId });
    return rec;
  }

  return {
    divisions, departments, agents, workflows, audit, approvals, tracker, records,
    department, overview, addRecord,
    workflowExport: (id) => {
      const w = workflows.find((x) => x.id === id);
      if (!w) throw Object.assign(new Error(`Unknown workflow: ${id}`), { status: 404 });
      return readJson(w.file);
    }, hasPrivate: () => Boolean(sources.private),
    meta: () => ({ divisions, departments, agents, workflows, sources: { aggregatesRetrievedAt: sources.aggregates.retrievedAt, github: sources.github.retrievedAt, privateSnapshot: Boolean(sources.private) } }),
  };
}
