---
tags: [studex-one, audit]
---
# Audit of existing code before building Studex One (2026-12-15)

Read before writing anything, as the brief asked. Back to [[README]].

## What is on `main`
| Piece | Where | State | Studex One uses it? |
|---|---|---|---|
| Agent OS server (Express, port 4000) | `server/index.js`, `server/routes/*` | Runs agents in-process: cashclaw, hermes, openhuman, cursor, farm | **Yes.** Studex One mounts at `/api/one` and reads live agent status from the same process |
| Pixel agent dashboard | `dashboard.html` | CSS pixel agents, purple theme | **Pattern reused**: PixelBots are a canvas take on the same idea, in the new orange-on-black system |
| Agent calling SDKs and CLI | `sdk/`, `scripts/agent-call.sh`, `docs/AGENT-CALLING.md` | Working | Not changed; the n8n library calls the Studex One API the same way |
| Dark Factory rig | `dark-factory-rig/` | Skills, guidance, Obsidian mirror paths | Referenced for the Obsidian layout of these notes |
| Hermes routes table | `server/agents/hermes.js` | **Request counts are hard-coded examples** | **Not shown.** Studex One only shows counters the process actually keeps (status, messages) |
| OpenHuman container list | `server/agents/openhuman.js` | **Hard-coded example containers** | **Not shown** for the same reason |

## Open, unmerged work this builds next to (30 open PRs on 2026-12-15)
- **#30 deploy docs and n8n templates** — approval gates and the daily-status-to-Notion workflow. Studex One's [[WORKFLOW-LIBRARY]] follows the same placeholder-credential and inactive-export rules, and its approval queue implements the "founder only authorizes" table in code.
- **#13 Studex OS: the online computer** — mission control and factory apps with pixel sprites. Not merged, so not imported; Studex One stays independent and can link to it once merged.
- **#20 Mission Control: company rooms** and **#5 / #6 / #7 Agent Central** — overlapping consoles. Studex One does not replace them; it gives one department-by-department view over the same Notion sources.
- **#35 onboarding bay** — the Client Support onboarding queue reads the same Mech Hangar register.
- **#12 Coms CRM and calling** — a future real feed for Sales Command and Client Support.

## Notion Command Centre (read-only)
The Studex Command Centre page holds the sources Studex One reads: the **Factory Board** (used as the Factory Tracker), **Businesses**, **Agent Dashboard**, **Studex VM Registry** and the **Mech Hangar / Mechs** register. Studex One snapshots them as counts only; see [[DATA-MODEL]].

## Not found / not reachable from the build machine
- **Spynel**: the Command Centre records it as reviewed, not installed or connected. No code to reuse.
- **Omalauncher**: no code in this repo or its open PRs.
- **Self-hosted n8n instance**: not reachable from here. Workflows are delivered as import files.
- **Obsidian vault**: lives on the founder's phone. These notes are written Obsidian-ready (front matter and `[[links]]`) for syncing.

## Findings worth acting on
1. The repo is **public**. Studex One keeps row-level Notion data (task titles, machine names, client names, amounts) in a git-ignored private snapshot and commits counts only.
2. 30 open PRs, one merged in total; 14 are older than 14 days (GitHub, 2026-12-15).
3. 0 of 25 Factory Board tasks carry an evidence link, and 0 of 15 Agent Dashboard rows are wired to data (Notion, 2026-12-15).
