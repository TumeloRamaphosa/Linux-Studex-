# n8n hosting (Studex)

n8n orchestrates StudBot client provisioning and internal status jobs. It must not be exposed to the open internet except where founder explicitly approves a **narrow webhook ingress**.

## Where it runs

- **Self-hosted** with **Docker Compose** on an existing Studex VM (mesh-only hostname, e.g. `${N8N_HOSTNAME}`)
- **Reachable only on the private mesh** for UI, API, and operator access
- **Not** on a public IP with port 5678 open

## Compose layout (reference)

Typical stack (pins and images live in internal infra repo—not committed here):

| Service | Purpose |
|---------|---------|
| `n8n` | Workflow engine |
| `postgres` | n8n credentials + execution data |
| `reverse proxy` (optional) | TLS termination on mesh, basic auth or SSO |

Volumes: persistent `n8n_data` and `postgres_data` on the VM disk; backups see [../README.md](../README.md).

## Authentication

- UI behind **basic auth** and/or **SSO** (founder-approved IdP)
- Disable sign-up; only service accounts for automation webhooks where needed
- Admin URL never linked from public sites

## Credentials and encryption

- Set n8n `N8N_ENCRYPTION_KEY` from the **machine secret store** (GCP Secret Manager agent on host, or sealed key file with `0600` perms)—**never** in git or this repo
- Per-integration credentials (Shopify, Notion, Obsidian git, SMTP draft API) stored in n8n’s credential vault after import; JSON templates use placeholder names only

## Postgres

- Bind Postgres to `127.0.0.1` on the host; only the `n8n` container connects
- **Logical backups** on a schedule to `${BACKUP_BUCKET}` (mesh-reachable storage)
- Test restore after major upgrades

## Shopify webhooks vs mesh-only

Shopify must deliver `orders/paid` to an HTTPS URL. The n8n UI stays on the mesh, but the **webhook endpoint** may need a controlled path to the public internet.

### Option A — Narrow authenticated ingress (requires founder approval)

Before enabling:

1. Founder approval record: path, tunnel name, no other routes exposed
2. **Cloudflare Tunnel** (or equivalent) exposing **only** e.g. `POST /webhook/studbot-shopify-orders`
3. **HMAC verification** in the first workflow node (reject body if `${SHOPIFY_WEBHOOK_SECRET}` mismatch)—do not rely on obscurity
4. Rate limit and log at the edge

Mark tunnel + public hostname as **production ingress** in Notion; teardown when client offboards.

### Option B — Poll from inside the mesh (no public ingress)

- Scheduled n8n job calls **Shopify Admin API** from the mesh (private egress only)
- Compare `updated_at` / order financial status for paid orders not yet in Notion **Deployments**
- Higher latency; no inbound firewall hole; still needs Admin API token in secret manager

Default recommendation for new setups: **Option B** until a founder approves Option A for a specific store.

## Activation policy

- Workflow JSON in this repo ships with **`"active": false`**
- Import on staging n8n first; test with Shopify test store or manual trigger
- Production activation = same approval class as live `bvm` when the workflow can spend or create VMs

## Related

- [README.md](./README.md) — workflow descriptions
- [../approval-gates.md](../approval-gates.md) — ingress and spend gates
- [../README.md](../README.md) — VM and secrets policy