# Studex Door

Talk to the agents on a Studex machine (Orgo computer, GCP VM, our own Linux
box) from a Claude chat, your phone, or the machine's own terminal.

```
Claude chat ──HTTPS──> Cloudflare tunnel ──> studex door (MCP, 127.0.0.1) ──> hermes / openclaw / vera / claude / codex
                         secret URL                                       └─> wiki search and read, vm_command (opt-in)
```

## On the machine

```bash
bash studex-door/install.sh      # once (the node bootstrap does this for you)
studex status                    # machine and which agents are installed
studex ask hermes "what's on today?"
studex ask all "summarise the sales pipeline"
studex door up                   # open the door, prints the connector URL
studex door url | studex door down
```

Every exchange is saved to the wiki at `Studex/Wiki/raw/<room>/door-YYYY-MM-DD.md`,
so agents can ingest it later.

## In Claude

claude.ai → Settings → Connectors → Add custom connector → paste the URL from
`studex door up`. Then, in any chat: "ask Hermes on the sales machine for today's
follow-ups" or "ask all agents what they're working on".

Tools: `list_agents`, `ask_agent`, `ask_all_agents`, `vm_command`, `wiki_search`, `wiki_read`.

## Safety

- The URL contains a random secret (stored in `~/.studex-door/secret`). Anyone
  with the URL can talk to the agents, so keep it private. To change it, delete
  that file and run `studex door up` again.
- `vm_command` (shell) is off unless you start the door with
  `STUDEX_DOOR_ALLOW_SHELL=1 studex door up`.
- The server listens only on 127.0.0.1; only the tunnel reaches it.
- Wiki tools cannot read outside the wiki folder.

## Agents

Defaults are in `studex_door.py` (`DEFAULT_AGENTS`). To change how an agent is
called, or add one, write `~/.studex-door/agents.json`:

```json
{
  "naledi": { "cmd": ["hermes", "chat", "--query-file", "-", "--quiet", "--profile", "naledi"],
              "stdin": true, "room": "agents", "about": "Naledi, CMO" }
}
```

`{message}` in `cmd` is replaced by the message; with `"stdin": true` it is piped in.

## Fixed URL

A quick tunnel gets a new URL on every `studex door up`. For one that never
changes, create a named Cloudflare tunnel (free) to `http://127.0.0.1:8765` and
start the door with `STUDEX_DOOR_PUBLIC_URL=https://door.yourdomain studex door up`.
Paid alternative: ngrok with a reserved domain.
