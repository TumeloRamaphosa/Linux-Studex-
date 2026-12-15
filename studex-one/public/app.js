import { bars, donut, funnel, series, stages, workflowGraph } from './charts.js';
import { mountFloor } from './pixelbots.js';

// The API lives at /api/one both in the standalone server and inside the Agent OS server.
const API = (window.STUDEX_ONE_API || '/api/one').replace(/\/$/, '');
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const get = async (p) => {
  const r = await fetch(API + p);
  if (!r.ok) throw new Error(`${p}: ${r.status}`);
  return r.json();
};

const state = { meta: null, dept: 'executive', division: 'all', stopFloor: null, last: null };
const KIND_LABEL = { source: 'Source', live: 'Live', derived: 'Derived', synthetic: 'Synthetic' };
const KIND_COLOR = { source: '#7bc47f', live: '#4fa3ff', derived: '#b8b2a7', synthetic: '#e8661c' };

function fmt(m) {
  if (m.value === null || m.value === undefined) return '—';
  if (m.format === 'zar') return (m.value < 0 ? '−R' : 'R') + Math.abs(Number(m.value)).toLocaleString('en-ZA');
  return typeof m.value === 'number' ? m.value.toLocaleString('en-ZA') : esc(m.value);
}

function chartFor(m) {
  const syn = m.provenance.kind === 'synthetic';
  switch (m.chart) {
    case 'bar': return bars(m.breakdown, { synthetic: syn });
    case 'donut': return donut(m.breakdown);
    case 'funnel': return funnel(m.breakdown, { synthetic: syn });
    case 'stages': return stages(m.breakdown || {});
    case 'series': return series(m.series);
    default: return '';
  }
}

function card(m, i) {
  const k = m.provenance.kind;
  const wide = ['bar', 'donut', 'funnel', 'stages', 'series'].includes(m.chart);
  return `<button class="card ${wide ? 'wide' : ''} ${k === 'synthetic' ? 'is-synthetic' : ''} ${m.tone ? 'tone-' + m.tone : ''}" data-i="${i}" aria-label="${esc(m.label)}, ${KIND_LABEL[k]} data. Open details.">
    <span class="chip ${k}">${KIND_LABEL[k]}</span>
    <h3>${esc(m.label)}</h3>
    <div class="value">${fmt(m)}<small>${esc(m.unit || '')}</small></div>
    ${chartFor(m)}
    ${m.note ? `<p class="note">${esc(m.note)}</p>` : ''}
    ${k === 'synthetic' ? '<p class="note">Synthetic test data. Not a real figure.</p>' : ''}
  </button>`;
}

function mixBar(p) {
  const total = Object.values(p).reduce((a, b) => a + b, 0) || 1;
  const pct = (n) => Math.round((n / total) * 100);
  return `<div class="mix" title="Where this department's numbers come from">
    <div class="bar">${Object.entries(p).map(([k, n]) => (n ? `<i style="width:${(n / total) * 100}%;background:${KIND_COLOR[k]}"></i>` : '')).join('')}</div>
    <div class="cap"><span>${pct(p.source + p.live + p.derived)}% real or derived</span><span>${pct(p.synthetic)}% synthetic</span></div>
  </div>`;
}

function openSheet(m) {
  const p = m.provenance;
  $('#sheet-body').innerHTML = `<h2>${esc(m.label)}</h2>
    <span class="chip ${p.kind}">${KIND_LABEL[p.kind]}</span>
    <dl><dt>Value</dt><dd>${fmt(m)} ${esc(m.unit || '')}</dd>
      <dt>Source</dt><dd>${esc(p.source)}</dd>
      ${p.retrievedAt ? `<dt>Read at</dt><dd>${esc(p.retrievedAt)}</dd>` : ''}
      ${p.note ? `<dt>Note</dt><dd>${esc(p.note)}</dd>` : ''}
      <dt>Division</dt><dd>${esc(state.division === 'all' ? 'Group-wide' : state.division)}</dd></dl>
    ${m.breakdown ? `<h3 style="font-size:13px;margin:10px 0 6px">Breakdown</h3><ul>${Object.entries(m.breakdown).map(([k, v]) => `<li>${esc(k)}: ${v}</li>`).join('')}</ul>` : ''}
    ${m.items && m.items.length ? `<h3 style="font-size:13px;margin:14px 0 6px">Records</h3><ul>${m.items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}`;
  $('#sheet').showModal();
}

async function renderGovernance(grid) {
  const [ap, au] = await Promise.all([get('/approvals'), get('/audit?limit=12')]);
  grid.insertAdjacentHTML('beforeend', `<h2 class="section-title">Approval queue · only the founder approves</h2>
    <div class="table">${ap.items.length ? `<table><thead><tr><th>Action</th><th>Target</th><th>Asked by</th><th>Status</th><th>Expires</th></tr></thead><tbody>
      ${ap.items.map((a) => `<tr><td>${esc(a.action)}</td><td>${esc(a.target)}</td><td>${esc(a.requestedBy)}</td><td>${esc(a.status)}</td><td class="mono">${esc(a.expiresAt || '—')}</td></tr>`).join('')}</tbody></table>`
      : '<p class="empty">No requests yet. Gated actions: ' + ap.gatedActions.map(esc).join(', ') + '.</p>'}</div>
    <h2 class="section-title">Audit trail · hash-chained, newest first</h2>
    <div class="table">${au.events.length ? `<table><thead><tr><th>#</th><th>When (UTC)</th><th>Actor</th><th>Action</th><th>Hash</th></tr></thead><tbody>
      ${au.events.map((e) => `<tr><td class="mono">${e.seq}</td><td class="mono">${esc(e.at.slice(0, 19))}</td><td>${esc(e.actor)}</td><td>${esc(e.action)}</td><td class="mono">${esc(e.hash.slice(0, 12))}…</td></tr>`).join('')}</tbody></table>`
      : '<p class="empty">No events yet.</p>'}</div>`);
}

async function renderExecutive(grid) {
  const ov = await get(`/overview?division=${encodeURIComponent(state.division)}`);
  grid.insertAdjacentHTML('beforeend', `<h2 class="section-title">All departments</h2><div class="overview">
    ${ov.departments.map((d) => `<a class="ov" href="#/${d.id}?division=${encodeURIComponent(state.division)}"><b>${esc(d.name)}</b><span>${esc(d.headline)}</span>${mixBar(d.provenance)}</a>`).join('')}</div>`);
}

async function renderWorkflows(grid, wfs) {
  if (!wfs.length) return;
  grid.insertAdjacentHTML('beforeend', '<h2 class="section-title">n8n workflows for this department · exported inactive</h2>');
  for (const w of wfs) {
    const ex = await get(`/workflows/${w.id}`);
    grid.insertAdjacentHTML('beforeend', `<div class="wf"><h4>${esc(w.name)}</h4><p>Trigger: ${esc(w.trigger)} · <span class="gate">Gate: ${esc(w.gates.join('; '))}</span></p><div class="wf-graph">${workflowGraph(ex)}</div><p>Reuses: ${esc((w.reuses || []).join(', '))}</p></div>`);
  }
}

async function render() {
  const { meta } = state;
  const dept = meta.departments.find((d) => d.id === state.dept) || meta.departments[0];
  state.dept = dept.id;
  document.querySelectorAll('#rail a').forEach((a) => a.setAttribute('aria-current', a.dataset.id === dept.id ? 'page' : 'false'));
  $('#division').value = state.division;
  const v = await get(`/departments/${dept.id}?division=${encodeURIComponent(state.division)}`);
  state.last = v;
  if (state.stopFloor) state.stopFloor();
  const main = $('#main');
  main.innerHTML = `<section class="dept-head">
      <div><h1><small>${String(dept.order).padStart(2, '0')} · ${esc(state.division === 'all' ? 'Group-wide view' : meta.divisions.find((d) => d.id === state.division).name)}</small>${esc(dept.name)}</h1><p>${esc(dept.charter)}</p></div>
      ${mixBar(v.provenance)}
    </section>
    <section class="grid" id="grid">
      ${v.metrics.map(card).join('')}
      <div class="floor"><canvas id="floor" aria-label="PixelBots on this floor"></canvas>
        <ul>${v.agents.map((a) => `<li><i style="background:${a.color}"></i><span><b>${esc(a.name)}</b> <em>${esc(a.responsibility)} · ${esc(a.authority)}</em></span></li>`).join('')}</ul></div>
    </section>`;
  state.stopFloor = mountFloor($('#floor'), v.agents);
  main.querySelectorAll('.card[data-i]').forEach((el) => el.addEventListener('click', () => openSheet(v.metrics[Number(el.dataset.i)])));
  const grid = $('#grid');
  if (dept.id === 'executive') await renderExecutive(grid);
  if (dept.id === 'governance') await renderGovernance(grid);
  await renderWorkflows(grid, v.workflows);
  document.body.dataset.ready = dept.id;
}

function fromHash() {
  const [path, query] = location.hash.replace(/^#\/?/, '').split('?');
  if (path) state.dept = path;
  const d = new URLSearchParams(query || '').get('division');
  state.division = d || 'all';
}

async function boot() {
  state.meta = await get('/meta');
  const { meta } = state;
  $('#rail').innerHTML = meta.departments.map((d) => `<a href="#/${d.id}" data-id="${d.id}"><span class="n">${String(d.order).padStart(2, '0')}</span>${esc(d.name)}</a>`).join('') +
    `<div class="foot">Numbers marked <b style="color:var(--accent)">Synthetic</b> are test data. Sources read ${esc(meta.sources.aggregatesRetrievedAt.slice(0, 10))}.${meta.sources.privateSnapshot ? ' Private detail loaded.' : ''}</div>`;
  $('#division').innerHTML = `<option value="all">Group-wide (all divisions)</option>` + meta.divisions.map((d) => `<option value="${d.id}">${esc(d.name)}${d.id === 'group' ? ' (holding)' : ''}</option>`).join('');
  $('#division').addEventListener('change', (e) => { location.hash = `#/${state.dept}?division=${encodeURIComponent(e.target.value)}`; });
  $("#rail").addEventListener('click', (e) => {
    const a = e.target.closest('a[data-id]');
    if (!a) return;
    e.preventDefault();
    location.hash = `#/${a.dataset.id}?division=${encodeURIComponent(state.division)}`;
  });
  addEventListener('hashchange', () => { fromHash(); render().catch(showError); });
  const tick = () => { $('#clock').textContent = new Date().toLocaleTimeString('en-ZA', { timeZone: 'Africa/Johannesburg', hour: '2-digit', minute: '2-digit' }) + ' SAST'; };
  tick(); setInterval(tick, 30e3);
  fromHash();
  await render();
}

function showError(e) {
  $('#main').innerHTML = `<div class="banner"><b>Studex One could not reach its API.</b> ${esc(e.message)}. Start it with <code>npm start</code> in studex-one/, or open it from the Agent OS server.</div>`;
}

boot().catch(showError);
