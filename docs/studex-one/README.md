---
tags: [studex-one, index]
aliases: [Studex One, Departmental Command Centre]
---
# Studex One — Departmental Command Centre

One console for the eight Studex departments, with a group-wide view and a division selector.
Built inside [Linux-Studex-](https://github.com/TumeloRamaphosa/Linux-Studex-) on top of the existing Agent OS server.

- [[AUDIT]] — what already existed and what Studex One reuses
- [[ARCHITECTURE]] — how the pieces fit, the API, and the release gates
- [[DATA-MODEL]] — the shared model for divisions, departments, agents, tasks, workflows, clients, tickets, financial records, approvals and audit events
- [[DESIGN-SYSTEM]] — colours, type, components, PixelBots and the three layouts
- [[AGENT-ROLES]] — who does what (Bloop, Toro, Quill, Nibb, Vexa, Zuzu, Plix, Rumo, Hermes, OpenClaw)
- [[WORKFLOW-LIBRARY]] — the eight n8n workflows
- [[FACTORY-TRACKER]] — dated progress entries
- [[NEXUS]] — the terminal command centre on the hub: `nexus status|board|log|dispatch|watch` and the tmux layout

## The one rule about numbers
Every number on screen carries a label:

| Label | Meaning |
|---|---|
| **Source** | Read from a real system (Notion, GitHub, the founder brief), with the date it was read |
| **Live** | Read from the running Studex One / Agent OS process right now |
| **Derived** | Computed from files in the repo (workflow library, test results) |
| **Synthetic** | Test data from `studex-one/lib/synthetic.js`. Not a real figure. Shown with an orange hatched band |

Nothing was copied from the reference screenshots. Departments without a real feed (sales pipeline, tickets, ledger, content queue) run on synthetic data until a feed posts real records to `/api/one/records/:entity`; the label then flips to Source by itself.

## Run it
```bash
cd studex-one && npm start          # http://127.0.0.1:4100, local only
npm test                            # 42 tests
```
Inside the Agent OS: `cd server && npm start`, then open `/studex-one/public/index.html`.
