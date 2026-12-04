# Studex Arcade (static hub)

**Owner:** Gamer agent (Head of Studex Arcade)  
**Branding:** Studex Arcade — powered by Stud-Bot  
**Theme:** Stud-Bot retro gaming hub (pixel UI, gold/purple StudEx palette, CRT scanlines; `assets/stud-bot-mark.svg`)

**Library:** `games-catalog.js` drives the hub grid and **All / Retro / New** filters.

## Layout

- `index.html` — hub
- `style.css` — Berzerker styling
- `arcade-frame.css` / `arcade-frame.js` — shared top bar on game pages
- `games/` — 2048, hextris, clumsy-bird, tetris, snake, racer

## Local serve

Bind to **localhost only** (do not expose on `0.0.0.0` in shared or production environments):

```bash
cd /path/to/Linux-Studex-
python3 -m http.server 8765 --bind 127.0.0.1
# open http://127.0.0.1:8765/agents/gamer/arcade/
```

## Android (offline APK)

See `android/README.md` for the WebView wrapper, asset sync script, and `./gradlew assembleDebug` once the Android SDK is installed.

## Licenses

Every game keeps its LICENSE in its folder. The hub lists all upstream projects in the **Open-source credits** section.
