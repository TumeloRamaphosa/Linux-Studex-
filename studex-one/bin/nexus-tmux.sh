#!/usr/bin/env bash
# Create or attach the `nexus` tmux session: board, droid, logs.
# Uses ~/.tmux.conf when present, otherwise the repo's .tmux.conf.
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
SESSION="${NEXUS_SESSION:-nexus}"
NEXUS="node $REPO/studex-one/bin/nexus.mjs"

command -v tmux >/dev/null || { echo "tmux is not installed (sudo apt-get install -y tmux)" >&2; exit 1; }

TMUX_CMD=(tmux)
if [ ! -f "$HOME/.tmux.conf" ] && [ -f "$REPO/.tmux.conf" ]; then
  TMUX_CMD=(tmux -f "$REPO/.tmux.conf")
fi

if ! "${TMUX_CMD[@]}" has-session -t "$SESSION" 2>/dev/null; then
  "${TMUX_CMD[@]}" new-session -d -s "$SESSION" -n board -c "$REPO"
  "${TMUX_CMD[@]}" send-keys -t "$SESSION:board" "$NEXUS watch ${NEXUS_WATCH_SECS:-15}" C-m

  "${TMUX_CMD[@]}" new-window -t "$SESSION" -n droid -c "$REPO"
  "${TMUX_CMD[@]}" send-keys -t "$SESSION:droid" "clear; echo 'Run: droid   (report in with: nexus log <agent> working \"...\")'" C-m

  "${TMUX_CMD[@]}" new-window -t "$SESSION" -n logs -c "$REPO"
  if systemctl --user cat studex-one.service >/dev/null 2>&1; then
    "${TMUX_CMD[@]}" send-keys -t "$SESSION:logs" "journalctl --user -u studex-one -n 50 -f" C-m
  elif systemctl cat studex-one.service >/dev/null 2>&1; then
    "${TMUX_CMD[@]}" send-keys -t "$SESSION:logs" "journalctl -u studex-one -n 50 -f" C-m
  else
    "${TMUX_CMD[@]}" send-keys -t "$SESSION:logs" "touch studex-one/logs/tracker.jsonl 2>/dev/null; tail -n 50 -F studex-one/logs/tracker.jsonl" C-m
  fi
  "${TMUX_CMD[@]}" select-window -t "$SESSION:board"
fi

if [ -n "${TMUX:-}" ]; then
  exec tmux switch-client -t "$SESSION"
else
  exec "${TMUX_CMD[@]}" attach -t "$SESSION"
fi
