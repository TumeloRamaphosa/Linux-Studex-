#!/usr/bin/env bash
# Installs Studex Door and the `studex` command on a Linux machine (Orgo, GCP, our own boxes).
# Usage: bash studex-door/install.sh            then: studex door up
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
DOOR_HOME="${STUDEX_DOOR_HOME:-$HOME/.studex-door}"
mkdir -p "$DOOR_HOME" "$HOME/.local/bin"

if [ ! -x "$DOOR_HOME/venv/bin/python" ]; then
  python3 -m venv "$DOOR_HOME/venv" 2>/dev/null || {
    command -v apt-get >/dev/null && { sudo apt-get update -y >/dev/null; sudo apt-get install -y python3-venv >/dev/null; }
    python3 -m venv "$DOOR_HOME/venv"; }
fi
"$DOOR_HOME/venv/bin/pip" install -q --upgrade pip
"$DOOR_HOME/venv/bin/pip" install -q "mcp>=1.12,<2"

if ! command -v cloudflared >/dev/null; then
  arch="$(uname -m)"; case "$arch" in x86_64) arch=amd64 ;; aarch64|arm64) arch=arm64 ;; esac
  curl -fsSL -o "$HOME/.local/bin/cloudflared" \
    "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-$arch"
  chmod +x "$HOME/.local/bin/cloudflared"
fi

chmod +x "$HERE/studex" "$HERE/studex_door.py"
ln -sf "$HERE/studex" "$HOME/.local/bin/studex"
case ":$PATH:" in *":$HOME/.local/bin:"*) ;; *) echo 'export PATH="$HOME/.local/bin:$PATH"' >> "$HOME/.bashrc" ;; esac
echo "Installed. Open a new shell (or: export PATH=\"\$HOME/.local/bin:\$PATH\"), then:"
echo "  studex status"
echo "  studex door up            # add STUDEX_DOOR_ALLOW_SHELL=1 in front to allow vm_command"
