// Deterministic SYNTHETIC test data. Every record says so in its provenance.
// Nothing here is a real client, ticket, sale or rand. Used only where no real
// source is connected yet, so the dashboards can be built and tested.
export const SYNTHETIC_SEED = 1515;
export const SYNTHETIC_SOURCE = `studex-one/lib/synthetic.js (seed ${SYNTHETIC_SEED}) - test data, not real`;

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const prov = { kind: 'synthetic', source: SYNTHETIC_SOURCE, note: 'SYNTHETIC test data' };
const STAGES = ['lead', 'qualified', 'proposal', 'negotiation', 'won', 'lost'];
const CHANNELS = ['email', 'whatsapp', 'web', 'phone'];
const PRIORITIES = ['low', 'normal', 'high', 'urgent'];
const CONTENT = ['Reel', 'Carousel', 'Blog post', 'Product shot', 'Newsletter'];
const CATEGORIES = { revenue: ['Online sales', 'Trade order', 'Subscription'], expense: ['Hosting', 'Packaging', 'Logistics', 'Ads'] };

export function generateSynthetic(divisionIds, { seed = SYNTHETIC_SEED, today = '2026-12-15' } = {}) {
  const rnd = mulberry32(seed);
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const int = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));
  const day = (offset) => {
    const d = new Date(`${today}T08:00:00Z`);
    d.setUTCDate(d.getUTCDate() - offset);
    return d.toISOString();
  };
  const out = { clients: [], tickets: [], ledger: [], content: [] };
  divisionIds.forEach((div, di) => {
    for (let i = 0; i < int(3, 9); i++) {
      out.clients.push({ id: `syn-cl-${div}-${i + 1}`, name: `Test client ${di + 1}.${i + 1}`, divisionId: div, stage: pick(STAGES), valueZar: int(5, 120) * 1000, provenance: prov });
    }
    for (let i = 0; i < int(2, 8); i++) {
      const opened = int(0, 20);
      const resolved = rnd() < 0.6 ? Math.max(0, opened - int(0, 5)) : null;
      out.tickets.push({ id: `syn-tk-${div}-${i + 1}`, divisionId: div, status: resolved === null ? pick(['open', 'pending']) : 'resolved', priority: pick(PRIORITIES), channel: pick(CHANNELS), openedAt: day(opened), resolvedAt: resolved === null ? null : day(resolved), provenance: prov });
    }
    for (let m = 0; m < 6; m++) {
      for (const type of ['revenue', 'expense']) {
        out.ledger.push({ id: `syn-fin-${div}-${m}-${type}`, divisionId: div, type, category: pick(CATEGORIES[type]), amountZar: int(2, 60) * 1000, date: day(m * 30).slice(0, 10), status: 'recorded', provenance: prov });
      }
    }
    for (let i = 0; i < int(1, 6); i++) {
      out.content.push({ id: `syn-ct-${div}-${i + 1}`, divisionId: div, format: pick(CONTENT), state: pick(['idea', 'drafting', 'awaiting-approval', 'scheduled']), provenance: prov });
    }
  });
  return out;
}
