---
tags: [studex-one, n8n]
---
# n8n workflow library

Back to [[README]]. Definitions: `studex-one/n8n/definitions.mjs`. Exports: `studex-one/n8n/workflows/*.json`. Rebuild with `node bin/build-n8n-library.mjs`.

| Workflow | Department | Trigger | Gate |
|---|---|---|---|
| Factory Tracker every 10 minutes | Engineering | Every 10 min | `STUDEX_TRACKER_NOTION=on` before writing a Factory Board row |
| 06:00 executive brief | Executive | 06:00 SAST | Gmail draft only, founder sends |
| Approval gate and OpenClaw hand-off | Governance | Webhook + every 5 min | Founder approves in Studex One; OpenClaw runs only approved, unexpired requests |
| Support ticket triage | Client Support | Webhook | Local Ollama classifies; reply is a draft |
| Agent health check | People | Every 5 min | Read-only on the Agent OS |
| Ledger import from CSV | Finance | Manual | Read-in only, no payments |
| Weekly content plan | Marketing | Saturday 18:00 | Asks the founder to approve publishing |
| Lead intake and draft reply | Sales | Webhook | Reply is a draft |

## Rules every export follows (tested)
- `active: false`. Turning a workflow on is the founder's call.
- No credentials in git: every credential id starts with `PLACEHOLDER_` and is replaced inside n8n.
- Every node named `External: …` sits downstream of a `Gate: …` node.
- Gmail nodes only create drafts.
- URLs come from n8n environment variables (`STUDEX_ONE_URL`, `AGENT_OS_URL`, `OLLAMA_URL`, `STUDEX_LEDGER_CSV_URL`).

## Importing (founder or authorized operator)
In n8n: **Workflows → Import from File**, pick a JSON from `studex-one/n8n/workflows/`, connect the placeholder credentials, set the environment variables, run it once by hand, then decide whether to activate it.
