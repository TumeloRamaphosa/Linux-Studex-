---
tags: [studex-one, design-system]
---
# Studex One design system

Back to [[README]]. Owner: **Bloop**. Source: `studex-one/public/app.css`.

## Colour tokens
| Token | Value | Use |
|---|---|---|
| `--bg-0` | `#0a0a0b` | Matte black page |
| `--bg-1` / `--bg-2` / `--bg-3` | `#121214` / `#1a1a1d` / `#242428` | Charcoal panels, cards, hover and inputs |
| `--line` / `--line-strong` | `#2c2c31` / `#3a3a40` | Hairlines |
| `--text-0` / `--text-1` / `--text-2` | `#f5f5f2` / `#c9c9c4` / `#8d8d88` | High-contrast white, body, muted |
| `--accent` / `--accent-deep` | `#e8661c` / `#cc5500` | Burnt orange: active state, attention numbers, charts |
| `--good` / `--warn` / `--bad` / `--live` | `#7bc47f` / `#f0b429` / `#ef5d50` / `#4fa3ff` | Status and provenance chips |

## Type
Inter (falls back to the system UI font) for text; JetBrains Mono / system mono for numbers, labels and code. No web fonts are downloaded, so it works offline.

## Components
- **Metric card**: label, provenance chip, big mono number with unit, optional chart and note. Click opens the drill-down sheet with source, read time, breakdown and records.
- **Provenance chip**: Source (green), Live (blue), Derived (grey), Synthetic (orange, hatched).
- **Synthetic card**: orange hatched band across the top, orange border, muted number and the line "Synthetic test data. Not a real figure."
- **Data-mix bar**: per department, how much is real or derived versus synthetic.
- **Charts** (`charts.js`, SVG, no library): bars, donut, funnel, Factory Board stages, revenue/expense series, n8n workflow graph.
- **PixelBots** (`pixelbots.js`): 12×12 canvas sprites at 4×, one per agent on the department floor, in the agent's colour; they bob and type. Motion stops for people who ask for reduced motion.

## Layouts
| Layout | Width | Behaviour |
|---|---|---|
| Desktop | ≥ 1200 px | Left department rail, 12-column grid, four KPI cards per row |
| Tablet | 768–1199 px | Rail becomes a scrolling tab strip; two cards per row |
| Samsung Fold, open | ~ 690–900 px | Header stacks; PixelBots floor stacks above the roster |
| Samsung Fold, cover / phones | ≤ 480 px | One card per row; division selector spans the width; tables scroll inside their panel |

Screenshots at 1440×900, 1024×1366, 882×1104 and 344×882 are in `studex-one/evidence/screenshots/`.
