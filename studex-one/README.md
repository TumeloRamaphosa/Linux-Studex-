# Studex One — Departmental Command Centre

Eight departments (Executive Office, Marketing Factory, Sales Command, Client Support, Finance Office,
Engineering Factory, People and Agent Resources, Legal, Security and Governance), each with a
group-wide view and a division selector. Zero runtime dependencies.

Every number is labelled **Source**, **Live**, **Derived** or **Synthetic**. Synthetic numbers are test
data and are drawn with an orange hatched band. Nothing is copied from reference screenshots.

```bash
npm start                 # UI + API at http://127.0.0.1:4100 (binds to localhost only)
npm test                  # 42 tests: model, provenance, divisions, gates, audit, n8n, API, secrets, nexus
npm run snapshot:github   # refresh GitHub numbers (read-only, needs gh)
npm run snapshot:public   # rebuild public counts from data/private/source-snapshot.json
node bin/build-n8n-library.mjs   # rebuild n8n exports from n8n/definitions.mjs
node bin/screenshots.mjs  # evidence screenshots (needs Playwright + Chromium)
node bin/nexus.mjs status # terminal command centre (see docs/studex-one/NEXUS.md)
bin/nexus-install.sh      # hub install: systemd --user service + ~/.local/bin/nexus
```

Inside the Agent OS server it is mounted at `/api/one` with the UI at `/studex-one/public/index.html`.
Founder approvals need `STUDEX_FOUNDER_TOKEN` set in the server environment; without it nothing can be approved.

Docs: [`docs/studex-one/`](../docs/studex-one/README.md). Evidence: [`evidence/`](evidence/).
