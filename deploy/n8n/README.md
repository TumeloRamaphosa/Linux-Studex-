# n8n deployment workflows (templates)

Importable **templates only**. Credentials are placeholders; workflows are **inactive** until you import and explicitly activate them on a mesh-hosted n8n instance ([hosting.md](./hosting.md)).

## Files

| File | Purpose |
|------|---------|
| [workflows/studbot-order-to-hermes-vm.json](./workflows/studbot-order-to-hermes-vm.json) | StudBot: paid order or bank confirm → Notion + Obsidian → founder wait → `bvm` → Hermes health → draft welcome email |
| [workflows/daily-status-to-notion.json](./workflows/daily-status-to-notion.json) | Daily agent team metrics into Notion |

## StudBot client flow (`studbot-order-to-hermes-vm`)

High-level graph:

```mermaid
flowchart LR
  A[Shopify orders/paid OR manual bank confirm] --> B[HMAC / validate]
  B --> C[Notion Deployments pending]
  B --> D[Obsidian note via vault git]
  C --> E[Notify founder]
  D --> E
  E --> F[Wait for founder approval]
  F --> G[bvm dry-run]
  G --> H[bvm live]
  H --> I[Hermes health check]
  I --> J[Update Notion + Obsidian]
  J --> K[Draft welcome email]
```

### Triggers

1. **Shopify** — `orders/paid` webhook with HMAC-SHA256 using `${SHOPIFY_WEBHOOK_SECRET}` (configure in Shopify admin; URL only after ingress approval—see [hosting.md](./hosting.md)).
2. **Manual** — "Bank payment confirmed" branch: operator starts from manual trigger with order id, client slug, and payment reference (no Shopify).

### Notion

- Database: **`Deployments`** (id `${NOTION_DEPLOYMENTS_DB_ID}`)
- Create row: client slug, order id, status `pending_approval`, cost estimate field (filled after dry-run), template `hermes-studbot`

### Obsidian

- Write deployment note via **git commit** to vault repo path `${OBSIDIAN_VAULT_REPO}` / `Deployments/${CLIENT_SLUG}.md` (use n8n Git node or Execute Command on mesh runner with deploy key from secret manager—never commit keys here).

### Founder approval

- **Wait** node resumes only when founder approval webhook fires (dashboard → n8n resume URL) **or** Notion polling detects `Approval status = Approved` set by founder.
- Agents do not resume this wait without proof of human approval ([../approval-gates.md](../approval-gates.md)).

### `bvm` steps

On approved path:

```bash
bvm partition ${CLIENT_SLUG} --company studbot --dry-run
# log output to Notion; then:
bvm partition ${CLIENT_SLUG} --company studbot
```

Use n8n **Execute Command** on a mesh SSH target or dedicated runner—adjust node to your environment.

### Health check

HTTP or script against Hermes on the new host (mesh-only URL `${HERMES_HEALTH_URL_TEMPLATE}`) — expect 200 and version payload.

### Client email

**Gmail / AgentMail draft node** — create draft only; founder sends from approved mailbox. Do not auto-send.

### Credentials to configure after import

| Placeholder credential name | Replaces |
|-----------------------------|----------|
| `PLACEHOLDER_Shopify_Webhook` | HMAC secret verification (custom code node env) |
| `PLACEHOLDER_Notion_API` | `${NOTION_API_TOKEN}` |
| `PLACEHOLDER_Git_Vault` | Deploy key for Obsidian vault |
| `PLACEHOLDER_SSH_BVM_Runner` | Mesh SSH to run `bvm` |
| `PLACEHOLDER_Email_Draft` | Draft-only mail API |

## Daily status (`daily-status-to-notion`)

- **Schedule:** daily (e.g. 07:00 Africa/Johannesburg)
- Aggregates (from internal APIs or static HTTP nodes—wire to your sources):
  - Sales pipeline counts
  - Deployments in progress / completed / failed
  - Agent error summaries (last 24h)
- Writes one row or updates a **Team status** page in Notion `${NOTION_STATUS_PAGE_ID}`

Keep read-only API tokens; no spend side effects.

## Reuse: internal agents vs clients

| Use case | Company flag | Workflow tweaks |
|----------|--------------|-----------------|
| **StudBot client** | `--company studbot` | Full flow including Shopify/bank, welcome draft |
| **Internal agent VM** | `--company studex` | Skip Shopify; manual trigger + approval; partition name e.g. `sentinel-prod` |
| **Per-client custom** | `--company <client_co>` | Clone workflow; change cloud-init template id and Notion DB properties |

Same gates apply: dry-run, founder approval, mesh-only services, secrets outside repo.

## Import steps

1. Open n8n on the mesh (`https://${N8N_HOSTNAME}`).
2. **Workflows → Import from file** — select JSON from `workflows/`.
3. Map placeholder credentials; set environment variables on the n8n host (not in JSON).
4. Leave **Inactive** until staging test and founder approval for production.
5. Document import date and version in Notion **Deployments** / internal change log.

## Related

- [hosting.md](./hosting.md)
- [../README.md](../README.md)
- [../approval-gates.md](../approval-gates.md)