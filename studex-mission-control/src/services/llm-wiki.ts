// Studex LLM wiki, after Karpathy's "LLM wiki" pattern, run as an
// autoresearch-style loop:
//   raw/   sources the agents never edit
//   wiki/  pages the agents write and keep current
//   WIKI.md the schema every agent follows (ingest, query, lint, research)
//   index.md and log.md as the map and the journal
// Search is ripgrep over plain markdown (no vector store). Each research turn
// is kept only if the lint score does not get worse; otherwise it is reverted,
// the same keep-or-discard rule autoresearch uses for experiments.

import type { App } from "obsidian";
import type { StudexRoom } from "../domain/rooms";

export const DEFAULT_WIKI_ROOT = "Studex/Wiki";

export type WikiJob = "ingest" | "research" | "lint" | "query";

export const WIKI_JOBS: ReadonlyArray<{ id: WikiJob; label: string; hint: string }> = [
  { id: "ingest", label: "Ingest", hint: "File new sources from raw/ into wiki pages" },
  { id: "research", label: "Research", hint: "Run one turn of the research loop" },
  { id: "lint", label: "Lint", hint: "Find broken links, orphans and contradictions" },
  { id: "query", label: "Ask", hint: "Answer a question from the wiki and file the answer" },
];

export function wikiPaths(root: string, room: StudexRoom) {
  const base = root.replace(/\/+$/, "") || DEFAULT_WIKI_ROOT;
  return {
    base,
    schema: `${base}/WIKI.md`,
    index: `${base}/index.md`,
    log: `${base}/log.md`,
    raw: `${base}/raw/${room.id}`,
    wiki: `${base}/wiki/${room.id}`,
    home: `${base}/wiki/${room.id}/${room.id}.md`,
    program: `${base}/wiki/${room.id}/program.md`,
    queue: `${base}/wiki/${room.id}/queue.md`,
  };
}

export function schemaNote(root: string): string {
  return `---
type: wiki-schema
---
# Studex LLM Wiki: rules for agents

This vault folder is a wiki that agents write and humans read. Follow these rules every time.

## Layout
- \`${root}/raw/<room>/\` holds sources: transcripts, emails, PDFs, call notes, web clips. **Never edit or delete raw files.**
- \`${root}/wiki/<room>/\` holds the pages you write. One idea, person, company, product or decision per page.
- \`${root}/index.md\` lists every page with a one-line summary. Keep it current.
- \`${root}/log.md\` is append-only. One line per job: \`- YYYY-MM-DD HH:MM <room> <job> <what changed>\`.
- \`${root}/wiki/<room>/program.md\` is the room's research program: the goal and what good looks like.
- \`${root}/wiki/<room>/queue.md\` is the room's open questions, one \`- [ ]\` line each.

## Page format
- Frontmatter: \`type\`, \`room\`, \`sources\` (list of raw paths), \`updated\` (YYYY-MM-DD).
- Start with a two-sentence summary. Link related pages with [[wikilinks]].
- Every claim cites a raw source or another page. If sources disagree, say so under **Conflicts**.

## Search
Use ripgrep, not memory: \`rg -n -i "<term>" "${root}"\`. Search before you write so you update a page instead of making a duplicate.

## Jobs
- **ingest**: read new files in raw/<room>/, update or create pages, update index.md, log it.
- **query**: answer from the wiki with links. If the answer is new knowledge, file it as a page.
- **lint**: report broken links, orphan pages, pages missing sources, stale pages (> 30 days), contradictions. Fix what you can.
- **research** (one loop turn):
  1. Read program.md and take the top unchecked line in queue.md.
  2. Run \`scripts/wiki-lint-score.sh\` and note the score.
  3. Search with rg, read the sources, write or update pages.
  4. Run the score again. If it went down, revert your edits (\`git checkout -- <files>\`) and write why in log.md. If it held or went up, keep them, tick the queue line and add any new questions you found.
  5. Stop after one question. The loop runs the next turn.

## Clients
- Client pages live in \`wiki/sales/clients/\`. DenchClaw (the CRM) is the source of truth for deals, stages and contacts.
- The block between \`<!-- crm:start\` and \`<!-- crm:end -->\` is synced from the CRM every 15 minutes. Never edit inside it; change the deal in DenchClaw instead.
- Write call notes, promises and preferences below the block. \`wiki/sales/pipeline.md\` is generated; do not edit it.
- Never copy passwords, ID numbers or card numbers into the wiki.
`;
}

/** Scores wiki health with ripgrep. Higher is better. Run from the vault root. */
export function lintScoreScript(root: string): string {
  return `#!/usr/bin/env bash
# Studex wiki health score. Higher is better. Usage: bash ${root}/lint-score.sh
set -u
W="${root}/wiki"
command -v rg >/dev/null || { echo "ripgrep (rg) is not installed" >&2; exit 2; }
pages=$(rg --files -g '*.md' "$W" 2>/dev/null | wc -l)
sourced=$(rg -l '^sources:' -g '*.md' "$W" 2>/dev/null | wc -l)
broken=0
while IFS= read -r link; do
  name="\${link%%|*}"; name="\${name##*/}"
  [ -z "$name" ] && continue
  rg --files -g "\${name}.md" "${root}" 2>/dev/null | grep -q . || broken=$((broken+1))
done < <(rg -o -N --no-filename '\\[\\[([^\\]#]+)' -r '$1' -g '*.md' "$W" 2>/dev/null | sort -u)
orphans=0
while IFS= read -r f; do
  base="$(basename "$f" .md)"
  rg -q -F "[[\${base}" -g '*.md' "${root}" -g "!$f" 2>/dev/null || orphans=$((orphans+1))
done < <(rg --files -g '*.md' "$W" 2>/dev/null)
score=$(( pages*2 + sourced*3 - broken*5 - orphans*2 ))
echo "pages=$pages sourced=$sourced broken_links=$broken orphans=$orphans score=$score"
`;
}

export function indexNote(root: string, rooms: readonly StudexRoom[]): string {
  const lines = rooms.map((r) => `- [[${root}/wiki/${r.id}/${r.id}|${r.name}]]: ${r.purpose}`);
  return `---
type: wiki-index
---
# Studex Wiki index

Agents keep this list current. One line per page.

## Rooms
${lines.join("\n")}

## Pages
`;
}

export function logNote(): string {
  return `---
type: wiki-log
---
# Wiki log

Append-only. Newest at the bottom.

`;
}

export function roomHomeNote(room: StudexRoom): string {
  return `---
type: room
room: ${room.id}
updated: ${new Date().toISOString().slice(0, 10)}
---
# ${room.name}

${room.purpose}

- Program: [[program]]
- Open questions: [[queue]]
- Sources folder: raw/${room.id}/
`;
}

export function programNote(room: StudexRoom): string {
  const sales =
    room.id === "sales"
      ? `
## Sales & Clients focus
- One page per client company and per contact: who they are, what they bought, open issues, next step and its date.
- One page per deal stage and per objection we hear, with the answer that worked.
- File every call, Zoom or WhatsApp transcript in raw/sales/ first, then ingest it.

## Selling like a luxury watch house
- The relationship comes before the sale. Know the client's business, goals and history before every call.
- Keep a client book: every promise, preference and date, so any agent can pick up the thread.
- Sell the outcome and the story, not the feature list. Show a demo built for them.
- Hold the price. Use a deposit to reserve build time instead of discounting.
- Follow up after delivery. Most growth comes from clients who come back and refer others.
`
      : "";
  return `---
type: program
room: ${room.id}
---
# ${room.name}: research program

## Goal
Keep an accurate, linked picture of ${room.name} that any agent can read before acting.

## Good looks like
- Every page has sources and a summary.
- No broken links or orphans.
- Open questions are answered or turned into tasks.
${sales}`;
}

export function queueNote(room: StudexRoom): string {
  const starters =
    room.id === "sales"
      ? [
          "Who are our current Super Agents clients and what does each one pay for?",
          "What questions do prospects ask most on calls and WhatsApp?",
          "What is our onboarding checklist for a new client?",
        ]
      : [
          `What does ${room.name} sell, to whom, and through which channels?`,
          `Who are the key partners and suppliers for ${room.name}?`,
          `What are the open decisions for ${room.name} this month?`,
        ];
  return `---
type: queue
room: ${room.id}
---
# ${room.name}: open questions

${starters.map((q) => `- [ ] ${q}`).join("\n")}
`;
}

/** The message sent to a room agent for one wiki job. */
export function wikiJobPrompt(job: WikiJob, room: StudexRoom, root: string, question = ""): string {
  const p = wikiPaths(root, room);
  const head = `Read ${p.schema} first and follow it. You are working in the ${room.name} room.`;
  switch (job) {
    case "ingest":
      return `${head} Job: ingest. Read every file in ${p.raw}/ that is not yet listed in any page's sources, then create or update pages in ${p.wiki}/, update ${p.index} and append one line to ${p.log}.`;
    case "research":
      return `${head} Job: one research loop turn. Use ${p.program} and the top open line in ${p.queue}. Search with rg, keep your edits only if the score from 'bash ${p.base}/lint-score.sh' does not go down, and log the turn in ${p.log}.`;
    case "lint":
      return `${head} Job: lint ${p.wiki}/. Fix broken links, orphans and pages without sources, list contradictions you cannot fix, and log it in ${p.log}.`;
    case "query":
      return `${head} Job: answer this from the wiki, with [[links]]: ${question || "(no question given)"} If the answer adds knowledge, file it as a page and log it.`;
  }
}

async function ensureFolder(app: App, folder: string): Promise<void> {
  const parts = folder.split("/").filter(Boolean);
  let cur = "";
  for (const part of parts) {
    cur = cur ? `${cur}/${part}` : part;
    if (!(await app.vault.adapter.exists(cur))) {
      await app.vault.createFolder(cur);
    }
  }
}

async function ensureNote(app: App, path: string, content: string): Promise<boolean> {
  if (await app.vault.adapter.exists(path)) {
    return false;
  }
  await app.vault.create(path, content);
  return true;
}

/** Creates any missing wiki folders and starter notes. Never overwrites a file. */
export async function scaffoldWiki(
  app: App,
  root: string,
  rooms: readonly StudexRoom[]
): Promise<{ created: string[] }> {
  const created: string[] = [];
  const base = root.replace(/\/+$/, "") || DEFAULT_WIKI_ROOT;
  await ensureFolder(app, base);
  if (await ensureNote(app, `${base}/WIKI.md`, schemaNote(base))) created.push(`${base}/WIKI.md`);
  if (await ensureNote(app, `${base}/index.md`, indexNote(base, rooms))) created.push(`${base}/index.md`);
  if (await ensureNote(app, `${base}/log.md`, logNote())) created.push(`${base}/log.md`);
  if (await ensureNote(app, `${base}/lint-score.sh`, lintScoreScript(base))) {
    created.push(`${base}/lint-score.sh`);
  }
  for (const room of rooms) {
    const p = wikiPaths(base, room);
    await ensureFolder(app, p.raw);
    await ensureFolder(app, p.wiki);
    if (await ensureNote(app, p.home, roomHomeNote(room))) created.push(p.home);
    if (await ensureNote(app, p.program, programNote(room))) created.push(p.program);
    if (await ensureNote(app, p.queue, queueNote(room))) created.push(p.queue);
  }
  return { created };
}
