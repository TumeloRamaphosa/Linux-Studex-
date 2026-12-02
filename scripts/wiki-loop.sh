#!/usr/bin/env bash
# =============================================================================
# Studex wiki research loop (headless).
#
# Runs one research turn at a time for a room, forever or N times, using any
# headless agent CLI. Each turn the agent takes the top open question from the
# room's queue, searches with ripgrep, writes pages, and keeps the edits only
# if the wiki's lint score did not drop. The loop itself also checks the score
# and reverts with git if the agent forgot to.
#
# Usage (run from the vault root, which should be a git repo):
#   ./wiki-loop.sh sales                 # loop until stopped
#   TURNS=5 ./wiki-loop.sh markets       # five turns
#   AGENT="hermes chat -q" ./wiki-loop.sh sales
#
# Env: WIKI_ROOT (default Studex/Wiki), AGENT (default "claude -p"),
#      SLEEP between turns in seconds (default 60)
# =============================================================================
set -uo pipefail

ROOM="${1:?Usage: wiki-loop.sh <room-id>}"
ROOT="${WIKI_ROOT:-Studex/Wiki}"
AGENT="${AGENT:-claude -p}"
TURNS="${TURNS:-0}"
SLEEP="${SLEEP:-60}"
SCORE="bash $ROOT/lint-score.sh"

[ -f "$ROOT/WIKI.md" ] || { echo "No $ROOT/WIKI.md here. Run 'Set up company rooms and wiki' in Obsidian first."; exit 1; }
git rev-parse --git-dir >/dev/null 2>&1 || { git init -q && git add -A && git commit -qm "wiki: start"; }

score_of() { $SCORE | sed -n 's/.*score=\(-\{0,1\}[0-9]*\).*/\1/p'; }

PROMPT="Read $ROOT/WIKI.md first and follow it. You are working in the $ROOM room. Job: one research loop turn. Use $ROOT/wiki/$ROOM/program.md and the top open line in $ROOT/wiki/$ROOM/queue.md. Search with rg, keep your edits only if the score from 'bash $ROOT/lint-score.sh' does not go down, and log the turn in $ROOT/log.md. Then stop."

n=0
while :; do
  n=$((n + 1))
  if ! grep -q '^- \[ \]' "$ROOT/wiki/$ROOM/queue.md" 2>/dev/null; then
    echo "[$ROOM] queue is empty. Add questions to $ROOT/wiki/$ROOM/queue.md."
    break
  fi
  before="$(score_of)"
  echo "[$ROOM] turn $n, score before: $before"
  $AGENT "$PROMPT" || echo "[$ROOM] agent exited with an error"
  after="$(score_of)"
  if [ -n "$before" ] && [ -n "$after" ] && [ "$after" -lt "$before" ]; then
    echo "[$ROOM] score dropped ($before -> $after), reverting this turn"
    git checkout -q -- "$ROOT" && git clean -qfd -- "$ROOT/wiki"
    printf -- '- %s %s research reverted by loop (score %s -> %s)\n' "$(date '+%Y-%m-%d %H:%M')" "$ROOM" "$before" "$after" >> "$ROOT/log.md"
  else
    echo "[$ROOM] kept (score $before -> $after)"
  fi
  git add -A "$ROOT" && git commit -qm "wiki($ROOM): research turn $n" || true
  [ "$TURNS" -gt 0 ] && [ "$n" -ge "$TURNS" ] && break
  sleep "$SLEEP"
done
