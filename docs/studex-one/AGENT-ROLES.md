---
tags: [studex-one, agents]
---
# Agent roles

Back to [[README]]. Source: founder brief, 2026-12-15. Data: `studex-one/data/public/agents.json`.

| Agent | Responsibility | Authority | Departments |
|---|---|---|---|
| Bloop | UI and design system | prepare | Marketing, Engineering |
| Toro | Application development | prepare | Engineering, Sales |
| Quill | Architecture and requirements | prepare | Engineering, Finance |
| Nibb | Integration research | prepare | Engineering, People |
| Vexa | Independent review | review | Governance, Executive, Finance |
| Zuzu | Automated testing | prepare | Engineering, Support |
| Plix | Documentation | prepare | Marketing, People |
| Rumo | Release preparation | prepare | Engineering |
| Hermes | Project management | coordinate | Executive, Sales, Support, People |
| OpenClaw | Authorized execution | execute after approval | Governance |
| Agent Chief Lord | Founder, the only approver | approve | Executive, Governance |

## How this build mapped to the roles
- **Quill**: [[DATA-MODEL]] and [[ARCHITECTURE]].
- **Bloop**: [[DESIGN-SYSTEM]], `public/app.css`, PixelBots.
- **Toro**: `lib/`, `server/handler.js`, `public/app.js`.
- **Nibb**: [[AUDIT]] and the Notion / GitHub source snapshots.
- **Zuzu**: `studex-one/test/` (35 tests) and the screenshot checks.
- **Plix**: these notes.
- **Rumo**: the draft pull request; nothing merged or deployed.
- **Vexa**: independent review done; its 3 serious and 9 smaller findings are fixed and covered by tests.
- **Hermes**: Factory Tracker entries.
- **OpenClaw**: executes nothing until the founder approves a request.
