#!/usr/bin/env bash
# =============================================================================
# Gives each Studex company room its own Orgo cloud computer.
#
# For every room it creates a Linux computer in the "studex" Orgo workspace
# (or reuses one with the same name), waits for it to run, and starts the
# Studex node bootstrap on it in the background. It prints the
# "orgo:<computer-id>" value to paste into each room's Computer setting.
#
# Usage:
#   export ORGO_API_KEY=sk_live_...
#   ./scripts/orgo-room-computers.sh                 # all rooms
#   ./scripts/orgo-room-computers.sh sales markets   # just these rooms
#
# Env: ORGO_RAM (GB, default 8), ORGO_CPU (default 4), STUDEX_BRANCH (default main)
# Needs: curl, python3
# =============================================================================
set -euo pipefail

: "${ORGO_API_KEY:?Set ORGO_API_KEY first (orgo.ai > API keys)}"
API="https://www.orgo.ai/api"
RAM="${ORGO_RAM:-8}"
CPU="${ORGO_CPU:-4}"
BRANCH="${STUDEX_BRANCH:-main}"
ROOMS=("$@")
[ ${#ROOMS[@]} -eq 0 ] && ROOMS=(meat markets agents coffee sales)

api() {
  local method="$1" path="$2" body="${3:-}"
  if [ -n "$body" ]; then
    curl -fsS -X "$method" "$API$path" -H "Authorization: Bearer $ORGO_API_KEY" \
      -H "Content-Type: application/json" --data-binary "$body"
  else
    curl -fsS -X "$method" "$API$path" -H "Authorization: Bearer $ORGO_API_KEY"
  fi
}
jget() { python3 -c "import json,sys; d=json.load(sys.stdin); print(eval(sys.argv[1], {'d': d}) or '')" "$1"; }

WS_ID="$(api GET /workspaces | jget "next((w['id'] for w in d.get('workspaces', []) if w.get('name') == 'studex'), '')")"
if [ -z "$WS_ID" ]; then
  WS_ID="$(api POST /workspaces '{"name":"studex"}' | jget "d.get('id')")"
  echo "Created Orgo workspace studex ($WS_ID)"
fi

EXISTING="$(api GET "/computers?workspace_id=$WS_ID" || echo '{}')"

for room in "${ROOMS[@]}"; do
  name="studex-$room"
  id="$(printf '%s' "$EXISTING" | jget "next((c['id'] for c in (d.get('computers', d) if isinstance(d, dict) else d) if isinstance(c, dict) and c.get('name') == '$name'), '')" 2>/dev/null || true)"
  if [ -z "$id" ]; then
    id="$(api POST /computers "{\"workspace_id\":\"$WS_ID\",\"name\":\"$name\",\"os\":\"linux\",\"ram\":$RAM,\"cpu\":$CPU}" | jget "d.get('id')")"
    echo "[$room] created computer $id"
  else
    echo "[$room] reusing computer $id"
  fi

  for _ in $(seq 1 60); do
    status="$(api GET "/computers/$id" | jget "d.get('status')")"
    [ "$status" = "running" ] && break
    sleep 5
  done
  [ "$status" = "running" ] || { echo "[$room] computer did not start (status: $status)"; continue; }

  extra="OPEN_DOOR=1"
  [ "$room" = "sales" ] && extra="$extra WITH_DENCHCLAW=1"
  cmd="nohup bash -c 'curl -fsSL https://raw.githubusercontent.com/TumeloRamaphosa/linux-studex-/$BRANCH/scripts/studex-node-bootstrap.sh | STUDEX_BRANCH=$BRANCH $extra bash' > ~/studex-bootstrap.log 2>&1 &"
  api POST "/computers/$id/bash" "$(python3 -c 'import json,sys; print(json.dumps({"command": sys.argv[1]}))' "$cmd")" >/dev/null
  echo "[$room] bootstrap started (log: ~/studex-bootstrap.log on the computer)"
  echo "[$room] room Computer setting: orgo:$id"
  echo "[$room] connector URL (once setup finishes): run 'studex door url' on the computer, or read ~/.studex-door/url"
done
