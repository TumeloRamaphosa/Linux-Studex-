# Studex Crew charter

Every seat reads this before it works. The orchestrator (`run.py`) is the only
thing that writes files, logs and money. Seats write text to stdout; nothing else.

## Seats
- **chief**: splits the goal into lanes. Plans only; never writes facts, never edits files.
- **scout**: one lane each. Reads its links and searches; reports facts it copied from a page.
- **writer**: turns the scout reports into one draft. Every claim carries its source URL.
- **verifier**: runs on a different provider than the writer. Opens nothing on trust:
  it is given the page text and says PASS with the exact line, or FAIL.

## Rules
1. A claim without a URL is not a claim. Leave it out.
2. Copy facts; do not paraphrase numbers, names or dates.
3. One lane, one scout, one file. Never touch another lane's work.
4. Say "not found" instead of guessing.
5. Money and retries are capped in code (`cfo.py`). If a cap is hit the run stops.
6. A draft reaches `verified/` only when `qa.py` passes every claim against the fetched page.

## Mistakes we already made
<!-- Append one line each time a run goes wrong: date, what happened, the rule that prevents it. -->
- Models leaked tool calls as raw JSON when given many tools: keep each seat to one tool, and make seats emit files, not conversation.
- Two bots on one Telegram/Discord token fought each other: one bot token, one owner.
