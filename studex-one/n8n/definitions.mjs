// Source of truth for the Studex One n8n workflow library.
// `node bin/build-n8n-library.mjs` turns these into importable n8n exports in n8n/workflows/.
//
// Library rules (checked by test/n8n.test.mjs):
//  - Every export is inactive (active: false). Turning one on is the founder's call.
//  - No credentials in git: every credential is a PLACEHOLDER_ id the operator replaces in n8n.
//  - A node named "External: ..." touches something outside Studex One (Notion, Gmail, OpenClaw).
//    It must sit downstream of a node named "Gate: ...".
//  - Gmail nodes only ever create drafts.
//  - URLs come from n8n environment variables ($env.STUDEX_ONE_URL, $env.AGENT_OS_URL, $env.OLLAMA_URL).

const ONE = '={{ $env.STUDEX_ONE_URL }}';
const cred = (type, name) => ({ [type]: { id: `PLACEHOLDER_${name.toUpperCase().replace(/\W+/g, '_')}`, name: `PLACEHOLDER ${name}` } });
const schedule = (name, interval) => ({ name, type: 'n8n-nodes-base.scheduleTrigger', typeVersion: 1.2, parameters: { rule: { interval: [interval] } } });
const http = (name, method, url, body) => ({
  name, type: 'n8n-nodes-base.httpRequest', typeVersion: 4.2,
  parameters: { method, url, ...(body ? { sendBody: true, specifyBody: 'json', jsonBody: body } : {}), options: { timeout: 15000 } },
});
const code = (name, jsCode) => ({ name, type: 'n8n-nodes-base.code', typeVersion: 2, parameters: { jsCode } });
const ifTrue = (name, leftValue) => ({
  name, type: 'n8n-nodes-base.if', typeVersion: 2,
  parameters: { conditions: { options: { caseSensitive: true, typeValidation: 'loose' }, combinator: 'and', conditions: [{ leftValue, rightValue: true, operator: { type: 'boolean', operation: 'true', singleValue: true } }] } },
});
// Calls that change Studex One records carry the feed token from an n8n credential (header x-feed-token).
const feedPost = (name, url, body) => ({ ...http(name, 'POST', url, body), parameters: { ...http(name, 'POST', url, body).parameters, authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth' }, credentials: cred('httpHeaderAuth', 'studex one feed token') });
const webhook = (name, path) => ({ name, type: 'n8n-nodes-base.webhook', typeVersion: 2, parameters: { httpMethod: 'POST', path, authentication: 'headerAuth', responseMode: 'onReceived' }, credentials: cred('httpHeaderAuth', 'studex one webhook header') });
const gmailDraft = (name, sendTo, subject, message) => ({ name, type: 'n8n-nodes-base.gmail', typeVersion: 2.1, parameters: { resource: 'draft', operation: 'create', subject, message, options: { sendTo } }, credentials: cred('gmailOAuth2', 'studex gmail') });

export const library = [
  {
    id: 'one-factory-tracker', name: 'Studex One: Factory Tracker every 10 minutes', departmentId: 'engineering', trigger: 'schedule',
    gates: ['STUDEX_TRACKER_NOTION switch must be "on"'], reuses: ['deploy/n8n daily-status-to-notion pattern (PR #30)', 'Notion Factory Board schema'],
    nodes: [
      schedule('Every 10 minutes', { field: 'minutes', minutesInterval: 10 }),
      http('Fetch tracker summary', 'GET', `${ONE}/api/one/tracker/summary?minutes=10`),
      code('Format entries', "const s = $input.first().json;\nreturn s.entries.map(e => ({ json: { Task: `[Studex One] ${e.text}`.slice(0, 200), Agent: e.agent, Stage: e.status === 'shipped' ? 'QA' : 'Building', at: e.at } }));"),
      ifTrue('Gate: tracker sync switched on', "={{ $env.STUDEX_TRACKER_NOTION === 'on' }}"),
      { name: 'External: Add Factory Board row', type: 'n8n-nodes-base.notion', typeVersion: 2.2, parameters: { resource: 'databasePage', databaseId: { __rl: true, mode: 'id', value: 'PLACEHOLDER_FACTORY_BOARD_DATABASE_ID' }, title: '={{ $json.Task }}', propertiesUi: { propertyValues: [] } }, credentials: cred('notionApi', 'studex notion') },
    ],
  },
  {
    id: 'one-daily-exec-brief', name: 'Studex One: 06:00 executive brief (Gmail draft)', departmentId: 'executive', trigger: 'schedule',
    gates: ['Draft only; founder sends'], reuses: ['Founder 6 AM email rhythm'],
    nodes: [
      schedule('06:00 SAST daily', { field: 'cronExpression', expression: '0 6 * * *' }),
      http('Fetch group overview', 'GET', `${ONE}/api/one/overview?division=all`),
      code('Compose brief', "const o = $input.first().json;\nconst lines = o.departments.map(d => `${d.name}: ${d.headline}`);\nreturn [{ json: { subject: `Studex One brief ${new Date().toISOString().slice(0,10)}`, body: lines.join('\\n') + '\\n\\nNumbers marked SYNTHETIC are test data.' } }];"),
      ifTrue('Gate: drafts enabled', "={{ $env.STUDEX_BRIEF_DRAFTS === 'on' }}"),
      gmailDraft('External: Save brief as Gmail draft', '={{ $env.STUDEX_FOUNDER_EMAIL }}', '={{ $json.subject }}', '={{ $json.body }}'),
    ],
  },
  {
    id: 'one-approval-gate', name: 'Studex One: approval gate and OpenClaw hand-off', departmentId: 'governance', trigger: 'webhook',
    gates: ['Founder approves in the Studex One console with the founder token', 'OpenClaw only runs approved, unexpired requests'], reuses: ['deploy/approval-gates.md (PR #30)', 'openclaw-intake gateway'],
    nodes: [
      webhook('Agent asks for a gated action', 'studex-one/approval-request'),
      http('Record pending request', 'POST', `${ONE}/api/one/approvals`, '={{ JSON.stringify({ action: $json.body.action, target: $json.body.target, requestedBy: $json.body.requestedBy }) }}'),
      schedule('Every 5 minutes', { field: 'minutes', minutesInterval: 5 }),
      http('List approved requests', 'GET', `${ONE}/api/one/approvals?status=approved`),
      code('One item per approved request', "return ($input.first().json.items || []).map(a => ({ json: a }));"),
      ifTrue('Gate: approved and unexpired', "={{ $json.status === 'approved' && new Date($json.expiresAt) > new Date() }}"),
      { name: 'External: Hand to OpenClaw', type: 'n8n-nodes-base.httpRequest', typeVersion: 4.2, parameters: { method: 'POST', url: `${ONE}/api/one/approvals/{{ $json.id }}/execute`, authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth', sendHeaders: true, headerParameters: { parameters: [{ name: 'x-agent', value: 'openclaw' }] }, options: { timeout: 15000 } }, credentials: cred('httpHeaderAuth', 'openclaw token (x-openclaw-token)') },
    ],
    edges: [['Agent asks for a gated action', 'Record pending request'], ['Every 5 minutes', 'List approved requests'], ['List approved requests', 'One item per approved request'], ['One item per approved request', 'Gate: approved and unexpired'], ['Gate: approved and unexpired', 'External: Hand to OpenClaw']],
  },
  {
    id: 'one-ticket-triage', name: 'Studex One: support ticket triage (local Ollama)', departmentId: 'support', trigger: 'webhook',
    gates: ['Reply is a Gmail draft, never sent'], reuses: ['Agent farm Ollama workers', 'openclaw-intake schemas'],
    nodes: [
      webhook('New support ticket', 'studex-one/ticket'),
      code('Normalise ticket', "const b = $input.first().json.body || {};\nreturn [{ json: { id: b.id || `tk-${Date.now()}`, divisionId: b.divisionId || 'group', channel: b.channel || 'email', text: String(b.text || '').slice(0, 4000), openedAt: new Date().toISOString() } }];"),
      http('Classify with local model', 'POST', '={{ $env.OLLAMA_URL }}/api/generate', "={{ JSON.stringify({ model: $env.OLLAMA_MODEL || 'llama3.2', stream: false, prompt: 'Classify this support ticket priority as low, normal, high or urgent. Reply with one word.\\n\\n' + $json.text }) }}"),
      code('Build ticket record', "const t = $('Normalise ticket').first().json;\nconst p = String($input.first().json.response || 'normal').toLowerCase().match(/low|normal|high|urgent/);\nreturn [{ json: { id: t.id, divisionId: t.divisionId, status: 'open', priority: p ? p[0] : 'normal', channel: t.channel, openedAt: t.openedAt, resolvedAt: null } }];"),
      feedPost('Store ticket in Studex One', `${ONE}/api/one/records/tickets`, '={{ JSON.stringify($json) }}'),
      ifTrue('Gate: reply drafts enabled', "={{ $env.STUDEX_SUPPORT_DRAFTS === 'on' }}"),
      gmailDraft('External: Draft acknowledgement', "={{ $('New support ticket').first().json.body.email }}", 'We have your request', 'Thanks, we have your request and will come back to you. (Draft for founder review.)'),
    ],
  },
  {
    id: 'one-agent-health', name: 'Studex One: agent health check every 5 minutes', departmentId: 'people', trigger: 'schedule',
    gates: ['Read-only on the Agent OS; writes only to the Studex One tracker'], reuses: ['Linux-Studex server /api/status'],
    nodes: [
      schedule('Every 5 minutes', { field: 'minutes', minutesInterval: 5 }),
      http('Read Agent OS status', 'GET', '={{ $env.AGENT_OS_URL }}/api/status'),
      code('Find agents not online', "const s = $input.first().json;\nconst down = (s.agents || []).filter(a => a.status !== 'online').map(a => a.name);\nreturn [{ json: { down, text: down.length ? `Agents not online: ${down.join(', ')}` : '' } }];"),
      ifTrue('Any agent down?', '={{ $json.down.length > 0 }}'),
      http('Log to Factory Tracker', 'POST', `${ONE}/api/one/tracker`, "={{ JSON.stringify({ agent: 'hermes', status: 'alert', text: $json.text }) }}"),
    ],
  },
  {
    id: 'one-ledger-import', name: 'Studex One: ledger import from CSV', departmentId: 'finance', trigger: 'manual',
    gates: ['Manual run only; import is read-in, no payments'], reuses: ['CashClaw finance agent'],
    nodes: [
      { name: 'Run import', type: 'n8n-nodes-base.manualTrigger', typeVersion: 1, parameters: {} },
      http('Fetch ledger CSV', 'GET', '={{ $env.STUDEX_LEDGER_CSV_URL }}'),
      code('Parse CSV rows', "const text = String($input.first().json.data || '');\nconst [head, ...rows] = text.trim().split(/\\r?\\n/);\nconst cols = head.split(',');\nreturn rows.map((r, n) => { const v = r.split(','); const o = Object.fromEntries(cols.map((c, i) => [c.trim(), (v[i] || '').trim()])); return { json: { id: o.id || `fin-${Date.now()}-${n}`, divisionId: o.divisionId, type: o.type, category: o.category, amountZar: Number(o.amountZar), date: o.date, status: 'recorded' } }; });"),
      feedPost('Store records in Studex One', `${ONE}/api/one/records/financial`, '={{ JSON.stringify($json) }}'),
    ],
  },
  {
    id: 'one-content-queue', name: 'Studex One: weekly content plan to approval queue', departmentId: 'marketing', trigger: 'schedule',
    gates: ['Publishing is requested, never done; founder approves'], reuses: ['Weekly Meat and StudBot content plan (Saturday 18:00)'],
    nodes: [
      schedule('Saturday 18:00', { field: 'cronExpression', expression: '0 18 * * 6' }),
      http('Fetch marketing view', 'GET', `${ONE}/api/one/departments/marketing?division=all`),
      code('Draft week plan', "const v = $input.first().json;\nreturn [{ json: { action: 'publish', target: `Week plan (${v.metrics.length} metrics reviewed)`, requestedBy: 'bloop' } }];"),
      http('Ask founder to approve publishing', 'POST', `${ONE}/api/one/approvals`, '={{ JSON.stringify($json) }}'),
    ],
  },
  {
    id: 'one-lead-intake', name: 'Studex One: lead intake and draft reply', departmentId: 'sales', trigger: 'webhook',
    gates: ['Reply is a Gmail draft, never sent'], reuses: ['openclaw-intake qualify rules', 'Sales Command pipeline'],
    nodes: [
      webhook('New lead', 'studex-one/lead'),
      code('Qualify lead', "const b = $input.first().json.body || {};\nconst score = (b.company ? 1 : 0) + (b.budgetZar > 0 ? 1 : 0) + (b.timeline ? 1 : 0);\nreturn [{ json: { id: b.id || `lead-${Date.now()}`, name: b.company || 'Unknown', divisionId: b.divisionId || 'group', stage: score >= 2 ? 'qualified' : 'lead', valueZar: Number(b.budgetZar) || 0 } }];"),
      feedPost('Store lead in Studex One', `${ONE}/api/one/records/clients`, '={{ JSON.stringify($json) }}'),
      ifTrue('Gate: reply drafts enabled', "={{ $env.STUDEX_SALES_DRAFTS === 'on' }}"),
      gmailDraft('External: Draft reply to lead', "={{ $('New lead').first().json.body.email }}", 'Thanks for reaching out', 'Thanks for your enquiry. (Draft for founder review.)'),
    ],
  },
];
