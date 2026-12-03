# Studex Rooms, LLM Wiki and the Sales & Clients floor

The Obsidian front end of Linux StudEx. One room per company, each with its own
computer, and a wiki that the agents write and keep current.

## What is built

**Studex Mission Control** (`studex-mission-control/`) is a fork of
[Herdr Mission Control](https://github.com/AgriciDaniel/obsidian-herdr) (MIT,
by Daniel Agrici). Herdr runs Claude Code, Codex, Hermes and other CLI agents in
persistent terminals inside the vault. The fork adds:

| Feature | What it does |
|---|---|
| **Rooms tab** | One card per company: Studex Meat, Global Markets, Super Agents, Studex Coffee, Sales & Clients. Shows each room's agents and whether they are working, blocked or done. |
| **Room computer** | Each room says where its agents run: `local`, `orgo:<computer-id>`, or an `https://` link to one of our own Linux machines. |
| **Add agent** | Spawns an agent with the room prefix (`sales-claude`, `meat-hermes`) so it lands in that room. |
| **LLM wiki** | `Studex/Wiki/` with `raw/` (sources, never edited), `wiki/` (pages agents write), `index.md`, `log.md`, and `WIKI.md` (the rules every agent follows). |
| **Wiki jobs** | Ingest, Research, Lint and Ask buttons on every room send the job to the room's lead agent. Answers are filed back into the wiki. |
| **Research loop** | `scripts/wiki-loop.sh` runs headless research turns. Each turn keeps its edits only if the wiki's lint score held or went up, otherwise it reverts with git. This is Karpathy's autoresearch keep-or-discard rule applied to a wiki. |
| **ripgrep search** | Agents search with `rg` over plain markdown. No vector database to run. `lint-score.sh` scores pages, sources, broken links and orphans. |

Agents are placed in rooms by, in order: name prefix (`sales-…`), the room's
lead agent (Vera leads Sales & Clients), the herdr workspace label, or the folder
the agent is working in. Anything else shows under **Unassigned**.

## Set up a room computer

On any Linux machine (our own boxes, a GCP VM, or an Orgo computer):

```bash
curl -fsSL https://raw.githubusercontent.com/TumeloRamaphosa/linux-studex-/main/scripts/studex-node-bootstrap.sh | bash
# add oh-my-hermes too:
curl -fsSL https://raw.githubusercontent.com/TumeloRamaphosa/linux-studex-/main/scripts/studex-node-bootstrap.sh | WITH_OMH=1 bash
```

Then install [Herdr](https://herdr.dev) and [Obsidian](https://obsidian.md),
enable **Studex Mission Control**, and run **Set up company rooms and wiki**.

One Orgo computer per room:

```bash
export ORGO_API_KEY=sk_live_...
./scripts/orgo-room-computers.sh            # all five rooms
./scripts/orgo-room-computers.sh sales      # just Sales & Clients
```

It prints `orgo:<id>` for each room. Paste that into the room's Computer field
in the plugin data (`.obsidian/plugins/studex-mission-control/data.json`,
`rooms[].computer`).

Run the research loop headless on any room computer, from the vault root:

```bash
TURNS=10 ./wiki-loop.sh sales                       # Claude Code
AGENT="hermes chat -q" ./wiki-loop.sh markets       # Hermes
```

## Talk to a machine's agents: Studex Door

Every room computer gets the `studex` command and **Studex Door**
([`studex-door/`](../studex-door/README.md)): `studex ask hermes "..."` or
`studex ask all "..."` on the machine, and `studex door up` to open a secret
HTTPS link (Cloudflare tunnel) that you add once as a claude.ai custom connector.
Then any Claude chat can list the machine's agents, ask Hermes, OpenClaw, Vera,
Claude Code or Codex, search the wiki, and (if turned on) run shell commands.
Every exchange is saved to the wiki. Orgo room computers open the door during setup.

## Sales & Clients: the next build

The goal: agents that sell our software factory products and look after
clients, on calls and chat, with the whole business in context.

**How it works**
1. Every client conversation is saved: Zoom transcripts, WhatsApp threads,
   emails and call notes go into `Studex/Wiki/raw/sales/` the moment they end.
2. Vera (DenchClaw CRM) owns the pipeline: lead → discovery call → demo →
   deposit → build → delivery → follow-up. One wiki page per client and contact.
3. Two agents join every call with us, including client calls: one speaks and
   one takes notes, checks facts against the wiki and drafts the follow-up.
4. After a deposit, we build the client a demo on our own Linux machines and
   host it there.
5. Agents practise: role-play sales calls against each other using real
   objections from the wiki, scored and logged, before they talk to clients.
6. The same agents appear on the Studex podcast to talk about the business.

### The CRM: DenchClaw (built)

[DenchClaw](https://github.com/DenchHQ/denchclaw) (MIT, built on OpenClaw) is the
Sales room's CRM and Vera's home. Deals, companies and people live in its DuckDB
database; its Gmail sync brings our email threads in as interactions.
It runs on the `studex-sales` Orgo computer (web UI on port 3100, gateway on 19001).

- `scripts/denchclaw/seed-pipeline.sh` adds a **deal** object shown as a kanban
  board with the software-factory stages: Lead → Discovery Call → Demo →
  Deposit Paid → Build → Delivered → Follow-up. Deals link to DenchClaw's own
  company and people records. Safe to run again.
- `scripts/denchclaw/crm-to-wiki.py` mirrors the CRM into the wiki every 15
  minutes (cron, set up by the bootstrap with `WITH_DENCHCLAW=1`): one page per
  client in `wiki/sales/clients/` and a generated `wiki/sales/pipeline.md`.
  Only the block between the `crm:start` and `crm:end` markers is rewritten, so
  agents' call notes, promises and preferences are kept. It reads a copy of the
  database, so a running DenchClaw is never locked.
- The CRM leads, the wiki mirrors: change deals in DenchClaw, write knowledge in
  the wiki.

Lead sources feeding the Lead stage:
- [OpenOutreach](https://github.com/eracle/OpenOutreach) (GPLv3, self-hosted):
  finds B2B prospects that fit our products and emails them from our own mailbox.
  Replies land in Gmail, which DenchClaw syncs.
- CashClaw (already in the Dark Factory rig): paid missions from marketplaces
  become deals once a client commits.

**Selling like a luxury watch house** (fundamentals we copy from how Rolex
boutiques sell): relationship before the sale, a client book with every
promise and preference, sell the story and a demo built for them, hold the
price and use deposits to reserve build time, and follow up after delivery.
These rules are written into the Sales room's `program.md`.

**Stack options** (free open source first, then paid):

| Need | Free / open source | Paid |
|---|---|---|
| Agent joins Zoom / Meet | [Vexa](https://github.com/Vexa-ai/vexa), [Attendee](https://github.com/attendee-labs/attendee), or an Orgo computer joining in its browser | Recall.ai |
| Real-time voice | [Pipecat](https://github.com/pipecat-ai/pipecat), [LiveKit Agents](https://github.com/livekit/agents) | Vapi, Retell |
| Speech | Whisper (STT), Kokoro or Piper (TTS) | ElevenLabs, Deepgram |
| On-screen avatar | MuseTalk, LivePortrait | Tavus, HeyGen Interactive Avatar |
| WhatsApp | [Evolution API](https://github.com/EvolutionAPI/evolution-api), Baileys (unofficial) | WhatsApp Cloud API (Meta) |
| CRM | [DenchClaw](https://github.com/DenchHQ/denchclaw) (built in) | HubSpot, Attio |
| Outbound lead generation | [OpenOutreach](https://github.com/eracle/OpenOutreach) | Apollo, Instantly |
| Client research and demo notebooks | [Open Notebook](https://github.com/lfnovo/open-notebook) | NotebookLM |
| Memory per client | [Honcho](https://github.com/plastic-labs/honcho) (self-host) | Honcho cloud |
| Agent runtimes | Hermes Agent + [oh-my-hermes](https://github.com/rlaope/oh-my-hermes), OpenClaw, Claude Code | |
| Command centre | Obsidian (source of truth) | Notion |
| Cloud computers | Our own Linux machines, GCP VMs | Orgo |

Open decisions are tracked in `Studex/Wiki/wiki/sales/queue.md`.
