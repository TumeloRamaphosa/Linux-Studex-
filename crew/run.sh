#!/usr/bin/env bash
# Phone -> Hermes -> ssh mac 'bash crew/run.sh "goal"'  (or run it yourself)
# Uses links in crew/inbox/links.txt. Exit 0 verified, 1 QA failed, 2 budget cap, 3 seat failed.
set -uo pipefail
cd "$(dirname "$0")"
exec python3 run.py "${1:-Research the links in inbox/links.txt and write a sourced brief}" "${@:2}"
