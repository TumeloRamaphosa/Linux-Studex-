# First Brain — Genesis (playable prototype)

Immersive **Brain Chamber** where a client enters a company intelligence centre and completes a voice-or-typed discovery interview. The central brain graph grows per chapter; approved exports become Obsidian-shaped Markdown plus a JSON graph.

**Demo company (synthetic only):** [RoboNoir Coffee (demo)](companies/robonoir-demo/SOUL.md) — slug `robonoir-demo`. All RoboNoir content in this folder is fictional demo data, not a real client.

## Run locally (offline)

From the **repository root**:

```bash
python3 -m http.server 8765 --bind 127.0.0.1
```

Open: [http://127.0.0.1:8765/agents/gamer/genesis/](http://127.0.0.1:8765/agents/gamer/genesis/)

Optional chamber: `?company=robonoir-demo` (default).

Controls: **WASD** move, **mouse** look (pointer lock), **Space** toggle gentle fly. **Mic** uses Web Speech where supported; typing always works. Link back to Studex Arcade: [../arcade/](../arcade/).

## Per-company chambers

```
companies/<slug>/SOUL.md   # agent name, tone, greeting, rules
```

Loader: `js/soul.js`. Swap personality or add `companies/acme/SOUL.md` and pass `?company=acme`.

## Adapter points (future)

| Integration | Hook | Genesis v0 |
|-------------|------|----------------|
| Voice API (cloud TTS/STT) | `js/voice-adapter.js` contract; stub `createRemoteVoiceAdapterStub()` | Web Speech only (`js/voice-web-speech.js`) |
| Hermes / OpenClaw agent | Replace `js/interview-engine.js` orchestration with backend turns; keep `chapters.js` as schema | Keyword scripted follow-ups only |
| Obsidian vault | `js/export-profile.js` → `buildMarkdownProfile()` (YAML frontmatter + `##` per chapter) | Download `.md` after approve |
| Graphify (or any graph consumer) | `buildGraphJson()` nodes/edges | Download `-graph.json` after approve |

## Persistence & consent

- Consent checkbox before persistence. If off, answers are not written to `localStorage` (confirm dialog still allows a ephemeral session).
- Key: `genesis-brain-v1:<slug>`.

## Vendored dependencies

- `vendor/three.module.js` and `vendor/examples/jsm/controls/*` — [Three.js](https://github.com/mrdoob/three.js) r0.160 (MIT). No CDN requests at runtime.

## Known limits

- Single room, single on-screen agent; no multiplayer.
- Speech recognition varies by browser (Chrome desktop is the reference); mic requires permission.
- Follow-ups are keyword heuristics, not LLM reasoning.
- 3D panels are lightweight DOM snippets, not spatial UI billboards.
- No server-side storage, auth, or deployment in this prototype.

## Studex Arcade

Hub tile: `agents/gamer/arcade/games-catalog.js` → **First Brain — Genesis**.