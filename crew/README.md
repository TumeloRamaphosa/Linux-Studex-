# Studex Crew

A four-seat research crew with guardrails in code, not prompts. Based on the
"split multi-agent architecture" note (Octop + Hermes cross-vendor QA).

| Seat | Default command | Job |
|---|---|---|
| chief | `claude -p` | splits the goal into up to 3 lanes (JSON); never writes facts |
| scout ×N | `claude -p` | one lane each, in parallel; report saved to `inbox/<run>/<slug>.md` |
| writer | `claude -p` | `drafts/<date>-<run>.md`; every claim ends with `<!-- url -->` |
| verifier | `hermes chat --query-file -` | **different provider**; PASS with the exact page line, or FAIL |

Change any seat in `crew.json` (command, provider, price per 1k characters).
When Octop is installed, point the chief, scout and writer seats at its CLI there.

## Run

```bash
echo "https://example.com/article" >> crew/inbox/links.txt   # or pass --links
bash crew/run.sh "Write a sourced brief on these links"
python3 crew/run.py "goal" --dry-plan                        # see the lanes, spend almost nothing
python3 crew/qa.py crew/drafts/<draft>.md                    # re-check a draft
```

Exit codes: `0` verified, `1` QA failed, `2` budget cap hit, `3` a seat failed.

## The guardrails

- **cfo.py**: every model call goes through it. Caps: `max_tasks`, `max_retries`
  (2), `max_usd`, per-call timeout. Every attempt is appended to `ledger.csv`.
  Past a cap the run stops. Cost is an estimate (characters × your rate), so
  set `usd_per_1k_chars` to your providers' prices.
- **qa.py**: fetches every cited page, strips HTML, asks the verifier, and only
  accepts a PASS when the quoted line really appears in the page. A draft is
  copied to `verified/` only when every claim passes.
- **board.log**: append-only, written by the orchestrator only. The record of what ran.
- **Provider check**: the run refuses to start if writer and verifier share a provider.
- **AGENTS.md**: the charter every seat reads, with a "Mistakes we already made"
  section. Add a line each time a run goes wrong.

## Hermes as the verifier and the phone

1. Set Hermes to a different provider from the writer (for example OpenAI, MiniMax
   or a local model). Put that name in `crew.json` → `seats.verifier.provider`.
2. Approval to your phone: set `notify.cmd` to whatever sends Hermes a message,
   for example `["hermes", "chat", "--query-file", "-", "--quiet"]` with a prompt
   telling it to forward the summary. Keep one bot token, one owner.
3. Phone trigger: from Hermes, `ssh <mac> 'bash ~/linux-studex-crew/crew/run.sh "goal"'`,
   or `studex ask` through Studex Door.

## Day 2: every morning at 07:00

`launchd/com.studex.crew.plist` is a template. Edit the paths, then:

```bash
cp crew/launchd/com.studex.crew.plist ~/Library/LaunchAgents/
launchctl load ~/Library/LaunchAgents/com.studex.crew.plist
```

Turn it on only after a few manual runs come back verified.
