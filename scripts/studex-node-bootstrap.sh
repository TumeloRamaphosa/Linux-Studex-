#!/usr/bin/env bash
# =============================================================================
# Studex node bootstrap: turns a fresh Linux machine (Orgo computer, GCP VM,
# or one of our own boxes) into a Studex room computer.
#
# Installs: git, ripgrep, Node 24, the Studex Mission Control Obsidian plugin
# into a vault, and optionally oh-my-hermes. Herdr and Obsidian are installed
# from their own sites (links printed at the end) because they ship their own
# installers.
#
# Usage:
#   STUDEX_VAULT=~/StudexVault ./scripts/studex-node-bootstrap.sh
#   WITH_OMH=1 ./scripts/studex-node-bootstrap.sh      # also install oh-my-hermes
# =============================================================================
set -euo pipefail

VAULT="${STUDEX_VAULT:-$HOME/StudexVault}"
REPO_URL="${STUDEX_REPO:-https://github.com/TumeloRamaphosa/linux-studex-}"
REPO_DIR="${STUDEX_REPO_DIR:-$HOME/linux-studex-}"
BRANCH="${STUDEX_BRANCH:-main}"
PLUGIN_ID="studex-mission-control"

log() { printf '\033[0;33m[studex]\033[0m %s\n' "$*"; }

need_sudo() { if [ "$(id -u)" -eq 0 ]; then "$@"; else sudo "$@"; fi; }

log "Installing base packages"
if command -v apt-get >/dev/null; then
  need_sudo apt-get update -y >/dev/null
  need_sudo apt-get install -y git curl ripgrep ca-certificates python3 tmux >/dev/null
fi

if ! node -v 2>/dev/null | grep -q '^v24'; then
  log "Installing Node 24"
  curl -fsSL https://deb.nodesource.com/setup_24.x | need_sudo bash - >/dev/null
  need_sudo apt-get install -y nodejs >/dev/null
fi

if [ -d "$REPO_DIR/.git" ]; then
  log "Updating $REPO_DIR"
  git -C "$REPO_DIR" fetch --depth 1 origin "$BRANCH" && git -C "$REPO_DIR" checkout -q FETCH_HEAD
else
  log "Cloning $REPO_URL ($BRANCH)"
  git clone --depth 1 --branch "$BRANCH" "$REPO_URL" "$REPO_DIR"
fi

log "Building Studex Mission Control"
cd "$REPO_DIR/studex-mission-control"
npm ci --silent
npm run build >/dev/null

DEST="$VAULT/.obsidian/plugins/$PLUGIN_ID"
mkdir -p "$DEST" "$VAULT/Studex/Wiki"
cp main.js manifest.json styles.css "$DEST/"
log "Plugin installed in $DEST"

if [ "${WITH_OMH:-0}" = "1" ]; then
  log "Installing oh-my-hermes (Hermes Agent operating layer)"
  curl -fsSL https://omher.app/install | sh
  log "Run 'omh setup' once to pick models"
fi

cat <<EOF

Done. Three steps left on this machine:
  1. Install Herdr 0.8+ from https://herdr.dev
  2. Install Obsidian desktop from https://obsidian.md and open $VAULT as a vault
  3. In Obsidian: Settings > Community plugins > enable "Studex Mission Control",
     then run the command "Set up company rooms and wiki"

Name agents with their room prefix (sales-claude, meat-hermes, markets-codex)
and they show up in that company's room.
EOF
