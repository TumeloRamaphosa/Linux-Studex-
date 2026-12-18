---
tags: [studex-one, nexus, terminal]
aliases: [Nexus, Terminal Command Centre]
---
# Nexus — the terminal command centre

`nexus` is the terminal face of Studex One. It runs on the hub VM (`studex-nexus-hub`), reads the
Studex One API on `127.0.0.1:4100`, and needs nothing but Node 20+. There is no second store: every
heartbeat, dispatch and status is a Factory Tracker entry (`logs/tracker.jsonl`), and every tracker
write lands in the hash-chained audit trail.

## Commands
```bash
nexus status              # fleet (tailscale + gcloud) joined with tracker heartbeats
nexus board               # each agent's latest entry: queued / working / blocked / review / done
nexus log droid working "deploying the hub"      # POST /api/one/tracker
nexus approvals [pending]                        # read only; the founder decides in the UI/API
nexus audit [limit]                              # recent events + chain verification
nexus dispatch toro worker-1 "run the tests"     # record + print the command; --run executes it
nexus watch 15            # refreshing status + board (the tmux "board" window)
```
Output is plain ANSI without box drawing, so it reads on a phone over SSH (Termux) at about 50
columns. `NO_COLOR=1` turns colour off; `--json` on `status` and `board` gives machine-readable output.

| Variable | Default | Meaning |
|---|---|---|
| `NEXUS_API` | `http://127.0.0.1:4100` | Studex One base URL (`/api/one` is added) |
| `NEXUS_MACHINE` | `hostname` | machine name stamped on `nexus log` entries |
| `NEXUS_GCLOUD` | on | `0` skips `gcloud compute instances list` (slow, needs compute scope) |
| `NEXUS_FLEET_FILE` | unset | saved `{"tailscale":…, "gcloud":…}` instead of live inventory |

### Reading `nexus status`
- **LIVE**: the machine is up and an agent reported from it in the last 30 minutes.
- **STALE**: up (or only known from the tracker) but no tracker entry from it for 30+ minutes, or never.
  A running VM is not proof that work is happening.
- **OFFLINE**: tailscale says offline and gcloud does not say `RUNNING`.

Inventory follows `tools/vm-command/vm_command.py`: `tailscale status --json` and
`gcloud compute instances list --format=json`. A source that is missing or failing is shown as
`unavailable (reason)`; the rest still renders.

### Board columns
The tracker model's statuses are `progress done waiting blocked alert shipped`. The board maps them:
`waiting` → queued, `progress` → working, `blocked`/`alert` → blocked, `done`/`shipped` → done.
The tracker has no review status, so `nexus log <agent> review "…"` writes a `waiting` entry tagged
`[review]`, which the board puts under review together with pending founder approvals.
`nexus log` also accepts `queued` and `working` as aliases.

Tracker entries now carry an optional `machine` field (`POST /tracker {agent,status,text,machine}`);
that is how heartbeats join to VMs. Older entries without it still show under AGENTS.

## How sessions report in
Any Droid, OpenClaw or cron session on the hub reports with one line:
```bash
nexus log droid working "refactoring the ledger import"
nexus log droid done "ledger import merged to feat/ledger"
nexus log droid blocked "needs the Shopify token"
```
From another machine, post straight to the API through an SSH tunnel or run it on the hub:
`gcloud compute ssh studex-nexus-hub --command 'nexus log toro done "tests green"'`.

`nexus dispatch <agent> <machine> <task>` records a queued entry and prints the exact command:
`cd ~/linux-studex && droid exec '<task>'` on the hub, or
`gcloud compute ssh <vm> --zone <zone> --quiet --command 'droid exec ...'` for a GCE VM
(`--ssh` uses plain ssh over tailscale). Nothing runs without `--run`; with `--run` the result is
logged as `done` or `alert`. `droid exec` is read-only unless you pass `--auto low|medium|high`.

## tmux layout
`nexus-tmux` (or `studex-one/bin/nexus-tmux.sh`) creates or attaches the `nexus` session:

| Window | Runs |
|---|---|
| `board` | `nexus watch 15` |
| `droid` | a shell in the repo, ready for `droid` |
| `logs` | `journalctl --user -u studex-one -f` |

It uses `~/.tmux.conf` when present, otherwise the repo's `.tmux.conf`.

## Deploying on the hub
```bash
git clone <repo> ~/linux-studex   # or unpack a git archive there
cd ~/linux-studex && git checkout feat/nexus-terminal
studex-one/bin/nexus-install.sh   # user unit + wrappers + 0600 env file, no sudo
sudo apt-get install -y tmux      # if missing
nexus-tmux
```
`nexus-install.sh` writes `~/.config/systemd/user/studex-one.service` (bound to 127.0.0.1 only,
`Restart=on-failure`), `~/.local/bin/nexus` and `~/.local/bin/nexus-tmux`, and
`~/.config/studex-one/env` (mode 0600) holding a generated `STUDEX_FOUNDER_TOKEN` unless
`NEXUS_CREATE_FOUNDER_TOKEN=0`. Read the token from that file when you approve; it is never in git.
It also enables user lingering so the service survives logout. No new port is opened: reach the
web UI with `ssh -L 4100:127.0.0.1:4100` (or `gcloud compute ssh … -- -L 4100:127.0.0.1:4100`).

Never expose the Agent OS server (`server/`, port 4000); it has no auth.
