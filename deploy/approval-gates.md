# Deployment approval gates

Who may **prepare**, **execute**, and **authorize** infrastructure and external actions. Agents never grant themselves production authority.

## Roles

| Role | People / agents | May prepare (dry-run, docs, drafts) | May execute live | May authorize |
|------|-----------------|-------------------------------------|------------------|---------------|
| **Agent Chief Lord** (founder) | Human founder | Yes | Yes | **Only role** that authorizes production deploys, VM creation, spend, DNS, access changes, and external sends |
| **Sentinel** | Agent | Yes | Yes **after** recorded founder go-ahead | No |
| **Cindy (OpenClaw)** | Agent | Yes | Yes **after** recorded founder go-ahead | No |
| **Robusca** | Agent | Yes | Yes **after** recorded founder go-ahead | No |
| Other agents | — | Read-only / suggest | No | No |

**Authorize** means: approving live `bvm`, turning on paid resources, opening firewall or tunnel ingress, changing IAM/mesh ACLs, publishing DNS, or sending client-facing email.

## Founder go-ahead (human only)

Production execution requires a **recorded founder go-ahead**. It must be issued by Agent Chief Lord from **his own session** on a device on the private mesh—for example:

- An **Approve** control on an authenticated internal dashboard (audit log captures user id and timestamp), or
- A Notion **Deployments** (or **Approvals**) property he sets himself (e.g. `Approval status = Approved`), or
- Equivalent signed action in the internal approvals system

**Agents must not** click Approve, flip Notion approval fields, impersonate the founder, or resume n8n Wait nodes that stand in for founder approval unless the platform cryptographically proves the founder action (webhook signed with founder-only credential).

If in doubt, stop and ask the founder to approve manually on mesh.

## What each approval must record

Every go-ahead log entry (dashboard DB, Notion, or audit trail) includes:

| Field | Example |
|-------|---------|
| **Who** | Founder user id (not an agent service account) |
| **When** | UTC timestamp |
| **What exactly** | VM name `studbot-acme`, template `hermes-v3`, zone `africa-south1-a`, `e2-standard-2`, 40 GB |
| **Cost estimate** | e.g. `~${COST_ESTIMATE_ZAR}/month` from dry-run |
| **Correlation id** | Notion deployment page id / Shopify order id |
| **Expires** | e.g. 24 hours from approval time |

After expiry, operators need a **new** founder approval before live `bvm` or ingress changes.

## Action matrix

| Action | Prepare without approval | Execute without founder approval |
|--------|--------------------------|----------------------------------|
| `bvm … --dry-run` | Sentinel, Cindy, Robusca | N/A (no side effects) |
| `bvm` live partition / destroy | Draft command in runbook | **Forbidden** |
| Create GCP VM / disk | Cost estimate in Notion | **Forbidden** |
| Increase spend (larger machine, extra disk) | Quote in approval record | **Forbidden** |
| DNS record (public) | Proposed record in ticket | **Forbidden** |
| Mesh/firewall/IAM change | Diff in ticket | **Forbidden** |
| Enable Cloudflare Tunnel / public webhook path | Document in [n8n/hosting.md](./n8n/hosting.md) | **Forbidden** |
| Send client welcome / transactional email | **Draft only** in AgentMail/Gmail draft | **Forbidden** (founder sends or explicitly approves send) |
| Import/activate n8n workflow in production | Keep `active: false` in repo templates | **Forbidden** until founder approves |
| Merge this repo’s deploy docs | Anyone via PR | Founder merges when satisfied (no auto-deploy from merge alone) |

## Operator workflow (Sentinel / Cindy / Robusca)

1. Receive trigger (Shopify paid order, manual bank confirm, or internal request).
2. Run **`bvm partition … --dry-run`**; attach output to Notion + Obsidian.
3. Notify founder (n8n or dashboard); set deployment status **Awaiting approval**.
4. **Stop.** Do not run live `bvm`, open ingress, or send email.
5. When approval record exists and is unexpired, run live steps in the runbook; health check; update Notion/Obsidian.
6. Create **draft** welcome email; founder reviews and sends.

## Violations

If live infrastructure ran without a valid approval record: halt further changes, preserve logs, notify founder immediately, and document incident in Notion. Do not attempt to "approve retroactively" without explicit founder instruction.

## See also

- [README.md](./README.md) — pre-flight checklist and `bvm` flow
- [n8n/README.md](./n8n/README.md) — Wait node and founder resume pattern