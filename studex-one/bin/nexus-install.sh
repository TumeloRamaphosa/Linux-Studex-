#!/usr/bin/env bash
# Install the Nexus terminal command centre for the current user (no sudo needed):
#   - studex-one.service as a systemd --user unit on 127.0.0.1:${PORT:-4100}
#   - ~/.config/studex-one/env (0600) for server secrets; created empty of values you did not ask for
#   - ~/.local/bin/nexus and ~/.local/bin/nexus-tmux wrappers
# Re-running is safe.
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
APP="$REPO/studex-one"
PORT="${PORT:-4100}"
NODE="$(command -v node || true)"
[ -n "$NODE" ] || { echo "node not found on PATH" >&2; exit 1; }
"$NODE" -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 20 ? 0 : 1)' || { echo "node >= 20 required" >&2; exit 1; }

CONF="$HOME/.config/studex-one"
ENVFILE="$CONF/env"
mkdir -p "$CONF" "$HOME/.local/bin" "$HOME/.config/systemd/user" "$APP/logs"
chmod 700 "$CONF"
if [ ! -f "$ENVFILE" ]; then
  umask 077
  {
    echo "# Studex One server environment. Keep this file 0600 and out of git."
    if [ "${NEXUS_CREATE_FOUNDER_TOKEN:-1}" = "1" ]; then
      echo "STUDEX_FOUNDER_TOKEN=$("$NODE" -e 'console.log(require("crypto").randomBytes(24).toString("hex"))')"
    fi
  } > "$ENVFILE"
fi
chmod 600 "$ENVFILE"

cat > "$HOME/.config/systemd/user/studex-one.service" <<UNIT
[Unit]
Description=Studex One command centre API (localhost only)
After=network-online.target

[Service]
WorkingDirectory=$APP
Environment=PORT=$PORT
EnvironmentFile=-$ENVFILE
ExecStart=$NODE bin/serve.mjs
Restart=on-failure
RestartSec=5

[Install]
WantedBy=default.target
UNIT

cat > "$HOME/.local/bin/nexus" <<WRAP
#!/bin/sh
exec "$NODE" "$APP/bin/nexus.mjs" "\$@"
WRAP
cat > "$HOME/.local/bin/nexus-tmux" <<WRAP
#!/bin/sh
exec "$APP/bin/nexus-tmux.sh" "\$@"
WRAP
chmod 755 "$HOME/.local/bin/nexus" "$HOME/.local/bin/nexus-tmux"

systemctl --user daemon-reload
systemctl --user enable studex-one.service >/dev/null
systemctl --user restart studex-one.service
# Without lingering, user services stop when the last SSH session closes.
loginctl enable-linger "$USER" 2>/dev/null || echo "note: could not enable linger; run: sudo loginctl enable-linger $USER" >&2

for _ in 1 2 3 4 5 6 7 8 9 10; do
  if curl -fsS "http://127.0.0.1:$PORT/api/one/health" >/dev/null 2>&1; then
    echo "studex-one.service healthy on 127.0.0.1:$PORT"
    exit 0
  fi
  sleep 1
done
echo "studex-one.service did not become healthy; see: journalctl --user -u studex-one -n 50" >&2
exit 1
