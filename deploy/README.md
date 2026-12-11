# Studex deployment playbook

How we provision and run agents on **Google Cloud Platform (GCP)** and on other machines reachable only over **the private mesh**. This document is policy and procedure—not a live runbook that creates resources by itself.

## Scope

- **GCP project:** `${GCP_PROJECT}`
- **Default zone:** `africa-south1-a`
- **Default shape (new client / standard agent host):** `e2-standard-2`, Ubuntu 24.04 LTS, **40 GB** boot disk
- **Network posture:** services bind to `127.0.0.1` or the private mesh; **no public listener** for SSH, dashboards, noVNC, or ttyd

Read **[approval-gates.md](./approval-gates.md)** before any change that spends money, creates VMs, opens DNS, changes access, or sends external email.

## Targets

| Target | When we use it | Notes |
|--------|----------------|--------|
| GCP VM | StudBot clients, Hermes partitions, shared automation hosts | Created via `bvm`; firewall denies `0.0.0.0/0` on admin ports |
| Private mesh node | Dev rigs, existing Studex VMs, founder laptops | Same binding rules; SSH and UIs only from mesh IPs |
| Local QEMU/UTM (this repo) | Local agent OS dev | See root [README](../README.md); not production client hosting |

## The `bvm` flow

`bvm` is our partition provisioner: it creates (or updates) a named VM slice, applies cloud-init, and installs the agent stack (for StudBot clients, typically a **Hermes** gateway on the new host).

### Always dry-run first

```bash
bvm partition <name> --company <co> --dry-run
```

Dry-run must print at minimum:

- VM name and `${GCP_PROJECT}` / zone
- Machine type and disk size
- Estimated monthly cost (or link to internal cost sheet)
- Firewall rules (confirm: no public SSH)
- cloud-init summary (packages, users, services)

**Live apply is forbidden** until Agent Chief Lord (founder) has given a **recorded go-ahead** that matches the dry-run output. See [approval-gates.md](./approval-gates.md).

### Live apply (after approval only)

```bash
bvm partition <name> --company <co>
```

Operators (Sentinel, Cindy/OpenClaw, Robusca) may run live **only** when the approval record is valid and unexpired.

### StudBot client convention

```bash
bvm partition <client-slug> --company studbot --dry-run
# after founder approval:
bvm partition <client-slug> --company studbot
```

Client slug must match Notion **Deployments** and Obsidian note naming (see [n8n/README.md](./n8n/README.md)).

## cloud-init

Every GCP VM gets a versioned cloud-init payload from `bvm` (not hand-edited on the machine). Standard goals:

1. **Base:** Ubuntu 24.04 updates, unattended-upgrades for security, non-root deploy user with sudo via SSH keys from secret manager (keys never in repo).
2. **Network:** Host firewall (`ufw` or equivalent) default deny incoming; allow SSH only from private mesh CIDR; application ports only on `127.0.0.1` unless explicitly mesh-only with auth.
3. **Agents:** Install Studex/Hermes stack per company template; systemd units enabled; logs to journal + optional forwarder (mesh-only).
4. **Secrets:** At boot, pull from GCP Secret Manager or machine keychain—**never** bake secrets into cloud-init files in git.
5. **Hardening:** Disable password SSH; fail2ban where appropriate; no Docker socket exposed.

Store cloud-init templates in the internal template repo (or `bvm` bundle); changes to templates need the same approval class as VM creation when they affect production.

## Service binding rules

| Service | Bind address | Exposure |
|---------|--------------|----------|
| SSH | Private mesh + bastion only | **Never** `0.0.0.0/0` |
| Studex API / OpenClaw gateway | `127.0.0.1` or mesh IP + TLS + auth | No public port |
| noVNC / ttyd / internal dashboards | Mesh only, behind login (SSO or basic auth + mesh) | No public port |
| n8n | Mesh only | Webhooks: see [n8n/hosting.md](./n8n/hosting.md) |
| Postgres (n8n, app DB) | `127.0.0.1` | Never public |

GCP VPC firewall: default deny ingress from the internet; allow only what founder approves (e.g. a single webhook path via tunnel—see n8n hosting doc).

## Secrets

| Do | Don't |
|----|--------|
| GCP Secret Manager, 1Password/keychain on approved devices | Commit `.env`, keys, or tokens to git |
| Reference placeholders in docs: `${GCP_PROJECT}`, `${SHOPIFY_WEBHOOK_SECRET}` | Paste secrets in chat, Notion body text, or Obsidian notes |
| Rotate on teardown or compromise | Reuse client webhooks across tenants |

n8n credential encryption key lives in the **host secret store** only ([n8n/hosting.md](./n8n/hosting.md)).

## Backups and snapshots

- **GCP:** Schedule disk snapshots (daily or per policy); retain per cost/compliance sheet; tag snapshots with `partition=<name>` and `company=<co>`.
- **Postgres (n8n):** Logical backups to mesh-accessible object storage with `${BACKUP_BUCKET}`; test restore quarterly.
- **Obsidian vault:** Git-backed vault repo; deployment notes are commits, not sole source of truth—Notion **Deployments** is the index.
- **Config:** Export `bvm` partition metadata and cloud-init version id into Notion on each live apply.

## Teardown

1. Confirm founder approval for destroy (same gate as create if production).
2. Export final logs/status to Notion + Obsidian note closure section.
3. Revoke Shopify webhooks / API keys for that client partition.
4. Delete GCP VM and snapshots per retention policy (or mark `decommissioned` and keep snapshots N days).
5. Remove DNS/tunnel records if any were approved for that client.
6. Audit secret manager: disable unused secrets.

```bash
bvm partition <name> --company <co> --destroy --dry-run
# after approval:
bvm partition <name> --company <co> --destroy
```

(Adjust flags to match your `bvm` version; dry-run first always.)

## Pre-flight checklist

Complete **before** live `bvm` (tick in Notion or internal dashboard):

- [ ] Dry-run output saved; VM name, zone, type, disk, and cost match approval record
- [ ] Founder go-ahead valid and not expired ([approval-gates.md](./approval-gates.md))
- [ ] `${GCP_PROJECT}` billing alert threshold OK
- [ ] cloud-init template version pinned and reviewed
- [ ] No secrets in git/chat; Secret Manager entries exist for this partition
- [ ] Firewall: no `0.0.0.0/0` on 22 or app ports
- [ ] Mesh connectivity verified from operator bastion
- [ ] Notion **Deployments** row created (status `pending` or `approved`)
- [ ] Obsidian deployment note path agreed (vault repo)
- [ ] For StudBot: order paid **or** bank payment confirmed; Shopify HMAC webhook tested in staging if ingress approved
- [ ] Post-deploy: health check script passes; client welcome email is **draft only** until founder sends

## Automation

Client order → VM → Hermes path is templated in **[n8n/](./n8n/)** (importable workflows, inactive by default). Do not activate workflows or public ingress without founder approval.

## Related docs

- [approval-gates.md](./approval-gates.md) — who may prepare vs authorize
- [n8n/README.md](./n8n/README.md) — StudBot workflow templates
- [n8n/hosting.md](./n8n/hosting.md) — where n8n runs and webhook ingress