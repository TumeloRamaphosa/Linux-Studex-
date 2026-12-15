---
tags: [studex-one, data-model]
---
# Shared data model

Back to [[README]]. Schema: `studex-one/model/schema.json`.

| Entity | Key fields | Where real data comes from today |
|---|---|---|
| **Division** | id, name, kind (group / operating / platform), aliases | Founder brief + company brain |
| **Department** | id, order 1–8, charter, lead agents, metric ids, workflows | Founder brief |
| **Agent** | id, responsibility, departments, authority (prepare / review / coordinate / execute-after-approval / approve), runtime | Founder brief + `server/agents/*` |
| **Task** | stage (Factory Board stages), department, division, gate, evidence | Notion Factory Board (counts) |
| **Workflow** | department, n8n file, trigger, gates, what it reuses | `studex-one/n8n/library.json` |
| **Client** | division, stage (lead → won / lost), value ZAR | None yet → synthetic until a feed posts |
| **Ticket** | division, status, priority, channel, opened / resolved | None yet → synthetic until a feed posts |
| **Financial record** | division, type (revenue / expense / budget / proposal), amount ZAR, status | None yet → synthetic; spend proposals from the VM Registry |
| **Approval** | action, target, requested by, status, decided by, expiry | Live, in Studex One |
| **Audit event** | seq, actor, action, detail, prevHash, hash | Live, in Studex One |

Every record and metric carries **provenance**: `kind` (source / live / derived / synthetic), `source` and `retrievedAt`.

## Divisions
Studex Group (holding), Studex Meat, Studex Global Markets, Studex Super Agents, Studex Coffee, Studex Wheat, Animal Exchange, NestVM, Queen Mother, Ryde. Notion company labels map to these through `aliases`; anything unmapped rolls up to the holding company, so the group-wide view always equals the sum of the divisions (tested).

## Public and private snapshots
- `data/private/source-snapshot.json` (git-ignored): row-level Notion data read on 2026-12-15. Kept in the Studex project files.
- `data/public/source-aggregates.json` (committed): counts only, built with `npm run snapshot:public`. A test checks that it matches the private file exactly and that no private title, machine name, client name or amount appears in any committed file.
- `data/public/github-snapshot.json`: refreshed with `npm run snapshot:github`.
