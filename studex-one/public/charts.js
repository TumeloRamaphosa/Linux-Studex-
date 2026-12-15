// Small dependency-free SVG charts for Studex One.
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const ACCENT = '#e8661c';
const RAMP = ['#e8661c', '#f59a52', '#b4461a', '#f5c49b', '#7a3412', '#d9a441', '#8d8d88'];

export function bars(breakdown, { synthetic = false } = {}) {
  const rows = Object.entries(breakdown || {}).sort((a, b) => b[1] - a[1]);
  if (!rows.length) return '<p class="note">Nothing recorded.</p>';
  const max = Math.max(...rows.map((r) => r[1]), 1);
  const h = rows.length * 22;
  const fill = synthetic ? 'url(#hatch)' : ACCENT;
  return `<svg class="chart" viewBox="0 0 300 ${h}" role="img" aria-label="Bar chart">
    <defs><pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#5a3017"/><rect width="3" height="6" fill="${ACCENT}"/></pattern></defs>
    ${rows.map(([k, v], i) => `<text class="lbl" x="0" y="${i * 22 + 14}">${esc(k)}</text>
      <rect x="110" y="${i * 22 + 4}" width="${Math.max(2, (v / max) * 150)}" height="12" rx="2" fill="${fill}"/>
      <text class="num" x="${116 + (v / max) * 150}" y="${i * 22 + 14}">${v}</text>`).join('')}
  </svg>`;
}

export function donut(breakdown) {
  const rows = Object.entries(breakdown || {}).filter((r) => r[1] > 0);
  const total = rows.reduce((a, r) => a + r[1], 0);
  if (!total) return '<p class="note">Nothing recorded.</p>';
  let a0 = -Math.PI / 2;
  const R = 34, r = 21, cx = 40, cy = 40;
  const arcs = rows.map(([k, v], i) => {
    const a1 = a0 + (v / total) * Math.PI * 2;
    const large = a1 - a0 > Math.PI ? 1 : 0;
    const p = (ang, rad) => `${cx + rad * Math.cos(ang)} ${cy + rad * Math.sin(ang)}`;
    const d = rows.length === 1
      ? `M ${cx} ${cy - R} A ${R} ${R} 0 1 1 ${cx - 0.01} ${cy - R} L ${cx - 0.01} ${cy - r} A ${r} ${r} 0 1 0 ${cx} ${cy - r} Z`
      : `M ${p(a0, R)} A ${R} ${R} 0 ${large} 1 ${p(a1, R)} L ${p(a1, r)} A ${r} ${r} 0 ${large} 0 ${p(a0, r)} Z`;
    a0 = a1;
    return `<path d="${d}" fill="${RAMP[i % RAMP.length]}"><title>${esc(k)}: ${v}</title></path>`;
  });
  return `<svg class="chart" viewBox="0 0 300 84" role="img" aria-label="Donut chart">${arcs.join('')}
    <text class="num" x="40" y="44" text-anchor="middle">${total}</text>
    ${rows.map(([k, v], i) => `<rect x="100" y="${6 + i * 15}" width="9" height="9" rx="2" fill="${RAMP[i % RAMP.length]}"/><text class="lbl" x="115" y="${14 + i * 15}">${esc(k)} · ${v}</text>`).join('')}
  </svg>`;
}

export function funnel(breakdown, { synthetic = false } = {}) {
  const rows = Object.entries(breakdown || {});
  const max = Math.max(...rows.map((r) => r[1]), 1);
  return `<svg class="chart" viewBox="0 0 300 ${rows.length * 22}" role="img" aria-label="Funnel">
    ${rows.map(([k, v], i) => {
      const w = Math.max(8, (v / max) * 200);
      return `<rect x="${150 - w / 2 + 40}" y="${i * 22 + 2}" width="${w}" height="16" rx="3" fill="${ACCENT}" opacity="${synthetic ? 0.55 : 1 - i * 0.12}"/>
      <text class="lbl" x="0" y="${i * 22 + 14}">${esc(k)}</text><text class="num" x="300" y="${i * 22 + 14}" text-anchor="end">${v}</text>`;
    }).join('')}
  </svg>`;
}

export function stages(breakdown) {
  const order = ['Intake', "Spec'd", 'Building', 'QA', 'Awaiting Chief Lord', 'Shipped', 'Blocked'];
  return `<div class="stages">${order.map((s) => `<div class="${s === 'Awaiting Chief Lord' && breakdown[s] ? 'hot' : ''}"><b>${breakdown[s] || 0}</b><span>${esc(s === 'Awaiting Chief Lord' ? 'Awaiting you' : s)}</span></div>`).join('')}</div>`;
}

export function series(points) {
  if (!points || !points.length) return '';
  const max = Math.max(...points.flatMap((p) => [p.revenue, p.expense]), 1);
  const W = 600, H = 110, step = W / points.length;
  const bw = step / 3;
  return `<svg class="chart" viewBox="0 0 ${W} ${H + 18}" role="img" aria-label="Revenue and expenses by month">
    ${points.map((p, i) => `
      <rect x="${i * step + 4}" y="${H - (p.revenue / max) * H}" width="${bw}" height="${(p.revenue / max) * H}" fill="${ACCENT}" opacity=".85"><title>${esc(p.label)} revenue R${p.revenue}</title></rect>
      <rect x="${i * step + 4 + bw + 2}" y="${H - (p.expense / max) * H}" width="${bw}" height="${(p.expense / max) * H}" fill="#6b6b66"><title>${esc(p.label)} expense R${p.expense}</title></rect>
      <text x="${i * step + 4}" y="${H + 14}">${esc(p.label.slice(5))}</text>`).join('')}
  </svg>`;
}

// Workflow graph from an n8n export: nodes placed by their n8n position.
export function workflowGraph(wf) {
  const xs = wf.nodes.map((n) => n.position[0]), ys = wf.nodes.map((n) => n.position[1]);
  const minX = Math.min(...xs), minY = Math.min(...ys);
  const W = Math.max(...xs) - minX + 200, H = Math.max(...ys) - minY + 80;
  const pos = Object.fromEntries(wf.nodes.map((n) => [n.name, [n.position[0] - minX + 10, n.position[1] - minY + 10]]));
  const edges = Object.entries(wf.connections).flatMap(([from, c]) => c.main.flat().map((t) => [from, t.node]));
  const kind = (n) => (n.name.startsWith('Gate:') ? 'gate' : n.name.startsWith('External:') ? 'ext' : /Trigger|webhook/i.test(n.type) ? 'trig' : 'step');
  const color = { gate: '#f0b429', ext: ACCENT, trig: '#4fa3ff', step: '#3a3a40' };
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Workflow ${esc(wf.name)}">
    ${edges.map(([a, b]) => `<path d="M ${pos[a][0] + 170} ${pos[a][1] + 22} C ${pos[a][0] + 205} ${pos[a][1] + 22}, ${pos[b][0] - 35} ${pos[b][1] + 22}, ${pos[b][0]} ${pos[b][1] + 22}" stroke="#55555c" fill="none" stroke-width="1.5"/>`).join('')}
    ${wf.nodes.map((n) => `<g><rect x="${pos[n.name][0]}" y="${pos[n.name][1]}" width="170" height="44" rx="6" fill="#1a1a1d" stroke="${color[kind(n)]}" stroke-width="1.5"/>
      <text class="lbl" x="${pos[n.name][0] + 8}" y="${pos[n.name][1] + 19}">${esc(n.name.length > 26 ? n.name.slice(0, 25) + '…' : n.name)}</text>
      <text x="${pos[n.name][0] + 8}" y="${pos[n.name][1] + 35}">${esc(n.type.replace('n8n-nodes-base.', ''))}</text></g>`).join('')}
  </svg>`;
}
