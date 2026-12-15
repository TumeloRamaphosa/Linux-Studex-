---
tags: [studex-one, architecture]
---
# Studex One architecture

Back to [[README]]. Model: [[DATA-MODEL]]. Look: [[DESIGN-SYSTEM]].

```
                 ┌─────────────────────────── Linux-Studex Agent OS (server/index.js :4000) ─┐
 Browser ──────▶ │ /studex-one/public/index.html   (static, no build step)                    │
 (desktop,       │ /api/one/*  ──▶ studex-one/server/handler.js (framework-free)              │
  tablet, Fold)  │                    │                                                       │
                 │                    ▼                                                       │
                 │            studex-one/lib/store.js ◀── live agent status (same process)     │
                 │      ┌──────────┼───────────┬──────────────┬─────────────┐                 │
                 │  sources.js  synthetic.js  approvals.js   audit.js    tracker.js            │
                 └──────┼──────────────────────┼──────────────┼─────────────┼────────────────┘
                        │                      │              │             │
     data/public/*.json (counts only)   founder token     logs/audit.jsonl  logs/tracker.jsonl
     data/private/ (git-ignored rows)   in env only       (hash-chained)
                        ▲
   Notion Command Centre + GitHub (read-only snapshots)          n8n (self-hosted) ──▶ /api/one/*
```

## Pieces
| Path | Job |
|---|---|
| `studex-one/model/schema.json` | Shared data model, validated by `lib/validate.js` |
| `studex-one/lib/sources.js` | Loads public aggregates, the optional private snapshot and the GitHub snapshot; maps Notion company labels to divisions |
| `studex-one/lib/metrics.js` | Builds every department metric for a division, each with provenance |
| `studex-one/lib/store.js` | Assembles everything; real records replace synthetic ones entity by entity |
| `studex-one/lib/approvals.js` | Release gates: request, founder decision, OpenClaw execution |
| `studex-one/lib/audit.js` | Append-only, SHA-256 hash-chained audit trail |
| `studex-one/lib/tracker.js` | Factory Tracker entries and the 10-minute summary |
| `studex-one/server/handler.js` | The `/api/one` API, usable as Express middleware or standalone |
| `studex-one/public/` | UI: `app.js`, `charts.js` (SVG), `pixelbots.js` (canvas) |
| `studex-one/n8n/` | Workflow library definitions and importable exports |

## API (`/api/one`)
| Method | Path | Notes |
|---|---|---|
| GET | `/health`, `/meta` | Health includes audit-chain status |
| GET | `/overview?division=` | One headline per department |
| GET | `/departments/:id?division=` | Metrics, agents and workflows for one department |
| GET | `/workflows`, `/workflows/:id` | Library and the n8n export |
| GET/POST | `/approvals` | Agents request gated actions |
| POST | `/approvals/:id/decision` | Founder only (`x-founder-token`) |
| POST | `/approvals/:id/execute` | OpenClaw only (`x-agent: openclaw` plus `x-openclaw-token`), approved and unexpired |
| GET | `/audit`, `/audit/verify` | Newest first; verify recomputes the chain |
| GET/POST | `/tracker`, `/tracker/summary?minutes=10` | Factory Tracker |
| POST | `/records/:entity` | `tickets`, `clients`, `financial` from real feeds; needs `x-feed-token`; validated |

## Release gates (kept as they were)
Founder rule, 2026-12-13: no sends, publishing, spending, Shopify access, credential or sharing changes, deletions, deploys or external changes without the founder's typed approval.

- Agents can only **request** one of the gated actions.
- Only a request carrying the founder token can **approve**. The token lives in the server environment (`STUDEX_FOUNDER_TOKEN`), never in git. With no token set, nothing can be approved.
- Only **OpenClaw** can **execute**, and it proves who it is with its own secret (`STUDEX_OPENCLAW_TOKEN`, sent as `x-openclaw-token`); only an approved request, only once, and only within 24 hours.
- Real feeds post records with `STUDEX_FEED_TOKEN` (`x-feed-token`). With no token set, record intake is off.
- With `STUDEX_AUDIT_KEY` set, the audit chain is an HMAC chain, so editing the log file cannot produce a valid chain.
- Inside the Agent OS server (which listens on every interface), row-level private data is off unless `STUDEX_ONE_SHOW_PRIVATE=1`, and `/studex-one/data` and `/studex-one/logs` are never served as static files.
- Every step lands in the hash-chained audit trail; editing, deleting or reordering an event breaks verification.
- n8n workflows are exported **inactive**, Gmail nodes only make **drafts**, and every node that touches something outside Studex One sits behind a `Gate:` node.

Studex One itself was built for **R0** with no new accounts or paid services, and nothing was deployed.
