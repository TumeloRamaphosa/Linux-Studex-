---
skill: "skill-security"
source: "superagent-ai/skills"
category: "Security"
tier: "Screen first"
stars: "82"
last_update: "2026-06-01"
license: "MIT"
added: "2026-12-14"
---

# skill-security

**Source:** `superagent-ai/skills`

**Install (text only, do not run without owner yes):**

```
npx skills add https://github.com/superagent-ai/skills --skill skill-security
```

**Purpose:** Audit an agent skill before installing: deterministic scanner (regex, Python AST, taint tracking, YARA) plus intent review for prompt injection, credential exfiltration, persistence, supply-chain

**Tier:** Screen first

**Notes:** Added 2026-12-14; Directly supports the Screen-first workflow; ships Python scanner scripts and YARA rules so screen the scripts first and only run on a throwaway VM. Repo last pushed 2026-08-15