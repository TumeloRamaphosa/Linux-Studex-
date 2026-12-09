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
#   WITH_DENCHCLAW=1 ./scripts/studex-node-bootstrap.sh # Sales room: DenchClaw CRM + wiki sync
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

log "Installing Studex Door (talk to this machine's agents from Claude)"
STUDEX_VAULT="$VAULT" bash "$REPO_DIR/studex-door/install.sh"
grep -q STUDEX_VAULT "$HOME/.bashrc" 2>/dev/null || echo "export STUDEX_VAULT=\"$VAULT\"" >> "$HOME/.bashrc"
if [ "${OPEN_DOOR:-0}" = "1" ]; then
  STUDEX_VAULT="$VAULT" "$HOME/.local/bin/studex" door up
fi

if [ "${WITH_OMH:-0}" = "1" ]; then
  log "Installing oh-my-hermes (Hermes Agent operating layer)"
  curl -fsSL https://omher.app/install | sh
  log "Run 'omh setup' once to pick models"
fi

if [ "${WITH_DENCHCLAW:-0}" = "1" ]; then
  log "Preparing DenchClaw CRM (Sales & Clients room)"
  command -v duckdb >/dev/null || curl -fsSL https://install.duckdb.org | sh
  DUCK_DIR="$HOME/.duckdb/cli/latest"
  SYNC="python3 $REPO_DIR/scripts/denchclaw/crm-to-wiki.py --vault $VAULT"
  ( crontab -l 2>/dev/null | grep -v 'crm-to-wiki.py'
    echo "*/15 * * * * PATH=$DUCK_DIR:/usr/local/bin:/usr/bin:/bin $SYNC >> $HOME/crm-sync.log 2>&1" ) | crontab -
  log "CRM to wiki sync scheduled every 15 minutes"
  cat <<DC

DenchClaw needs one interactive step (it asks for your Dench API key), so run it
yourself in a Herdr terminal on this machine:
  npx denchclaw@latest bootstrap        # add --skip-daemon-install if there is no systemd
  $REPO_DIR/scripts/denchclaw/seed-pipeline.sh
CRM: http://localhost:3100   Gateway: 19001 (use 'openclaw --profile dench ...')
Telemetry is on by default; see TELEMETRY.md in the DenchClaw repo to turn it off.
DC
fi

cat <<EOF

Done. Talk to this machine's agents with: studex ask hermes "hello"  (or: studex ask all "...")
Open the door for Claude with: studex door up    (then add the printed URL as a claude.ai connector)

Three steps left on this machine:
  1. Install Herdr 0.8+ from https://herdr.dev
  2. Install Obsidian desktop from https://obsidian.md and open $VAULT as a vault
  3. In Obsidian: Settings > Community plugins > enable "Studex Mission Control",
     then run the command "Set up company rooms and wiki"

Name agents with their room prefix (sales-claude, meat-hermes, markets-codex)
and they show up in that company's room.
EOF
