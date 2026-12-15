// Release gates. Agents may REQUEST an action. Only the founder may APPROVE it,
// proven by a founder-only token the server holds in its environment (never in git).
// OpenClaw may mark an APPROVED, unexpired request as executed. Everything is audited.
import { randomUUID, timingSafeEqual } from 'node:crypto';

export function tokenMatches(expected, given) {
  if (!expected || typeof given !== 'string' || given.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}

// Actions that always need the founder's typed yes (founder rule, 2026-12-13).
export const GATED_ACTIONS = [
  'send-message', 'publish', 'spend-money', 'shopify-access', 'change-credentials',
  'change-sharing', 'delete-files', 'deploy', 'external-change', 'run-script-on-founder-system',
];

const AGENT_IDS = new Set(['bloop', 'toro', 'quill', 'nibb', 'vexa', 'zuzu', 'plix', 'rumo', 'hermes', 'openclaw', 'n8n']);

export class ApprovalQueue {
  constructor({ audit, founderToken = process.env.STUDEX_FOUNDER_TOKEN || '', openclawToken = process.env.STUDEX_OPENCLAW_TOKEN || '', ttlHours = 24, clock = () => new Date() } = {}) {
    this.audit = audit;
    this.founderToken = founderToken;
    this.openclawToken = openclawToken;
    this.ttlMs = ttlHours * 3600e3;
    this.clock = clock;
    this.items = new Map();
  }

  isFounder(token) {
    return tokenMatches(this.founderToken, token);
  }

  request({ action, target = '', requestedBy }) {
    if (!GATED_ACTIONS.includes(action)) throw Object.assign(new Error(`Unknown gated action: ${action}`), { status: 400 });
    if (!AGENT_IDS.has(requestedBy)) throw Object.assign(new Error(`Unknown requester: ${requestedBy}`), { status: 400 });
    const now = this.clock().toISOString();
    const a = { id: randomUUID(), action, target: String(target).slice(0, 200), requestedBy, status: 'pending', requestedAt: now, decidedBy: null, decidedAt: null, expiresAt: null };
    this.items.set(a.id, a);
    this.audit.record(requestedBy, 'approval.requested', { id: a.id, action, target: a.target });
    return a;
  }

  decide(id, { approve, founderToken, actor = 'unknown' }) {
    const a = this.get(id);
    if (!this.isFounder(founderToken)) {
      this.audit.record(actor, 'approval.decision-refused', { id, reason: 'not founder' });
      throw Object.assign(new Error('Only the founder can approve or reject.'), { status: 403 });
    }
    if (a.status !== 'pending') throw Object.assign(new Error(`Request is ${a.status}`), { status: 409 });
    const now = this.clock();
    a.status = approve ? 'approved' : 'rejected';
    a.decidedBy = 'founder';
    a.decidedAt = now.toISOString();
    a.expiresAt = approve ? new Date(now.getTime() + this.ttlMs).toISOString() : null;
    this.audit.record('founder', approve ? 'approval.approved' : 'approval.rejected', { id, action: a.action, expiresAt: a.expiresAt });
    return a;
  }

  // OpenClaw asks to execute. Allowed only for an approved, unexpired request, and only
  // with OpenClaw's own secret (STUDEX_OPENCLAW_TOKEN). A header that merely says "openclaw" is not enough.
  authorizeExecution(id, { agent, openclawToken }) {
    const a = this.get(id);
    if (agent !== 'openclaw' || !tokenMatches(this.openclawToken, openclawToken)) {
      this.audit.record(String(agent || 'unknown').slice(0, 40), 'execution.refused', { id, reason: 'only OpenClaw, with its token, executes' });
      throw Object.assign(new Error('Only OpenClaw executes approved actions.'), { status: 403 });
    }
    if (a.status === 'approved' && new Date(a.expiresAt) < this.clock()) a.status = 'expired';
    if (a.status !== 'approved') {
      this.audit.record('openclaw', 'execution.refused', { id, reason: `status ${a.status}` });
      throw Object.assign(new Error(`Not approved (status: ${a.status}).`), { status: 409 });
    }
    a.status = 'executed';
    this.audit.record('openclaw', 'execution.authorized', { id, action: a.action, target: a.target });
    return a;
  }

  get(id) {
    const a = this.items.get(id);
    if (!a) throw Object.assign(new Error('No such request'), { status: 404 });
    return a;
  }

  list() {
    return [...this.items.values()];
  }
}
