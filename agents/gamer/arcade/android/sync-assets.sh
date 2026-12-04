#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
ARCADE="$(cd "$ROOT/.." && pwd)"
DEST="$ROOT/app/src/main/assets/www"

rm -rf "$DEST"
mkdir -p "$DEST"

rsync -a --exclude 'android/' \
  "$ARCADE/index.html" \
  "$ARCADE/style.css" \
  "$ARCADE/main.js" \
  "$ARCADE/games-catalog.js" \
  "$ARCADE/arcade-frame.css" \
  "$ARCADE/arcade-frame.js" \
  "$ARCADE/README.md" \
  "$DEST/"

rsync -a "$ARCADE/assets/" "$DEST/assets/"
rsync -a "$ARCADE/games/" "$DEST/games/"

echo "Synced Studex Arcade to $DEST"