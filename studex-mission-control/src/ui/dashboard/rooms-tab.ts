import { Notice, setIcon } from "obsidian";
import {
  UNASSIGNED_ROOM_ID,
  buildRoomViews,
  describeComputer,
  pickRoomAgent,
  type RoomView,
} from "../../domain/rooms";
import type { CoordinatorState } from "../../services/herdr-coordinator";
import {
  DEFAULT_WIKI_ROOT,
  WIKI_JOBS,
  scaffoldWiki,
  wikiJobPrompt,
  wikiPaths,
  type WikiJob,
} from "../../services/llm-wiki";
import { resolveAgentDisplayLabel, type DashboardTabHost } from "./types";

const roomDrafts = new Map<string, string>();

export function renderRoomsTab(
  host: DashboardTabHost,
  panel: HTMLElement,
  state: CoordinatorState
): void {
  const settings = host.getSettings();
  const rooms = settings.rooms ?? [];
  const wikiRoot = settings.wikiRoot || DEFAULT_WIKI_ROOT;
  const snap = state.serverRunning ? state.snapshot : null;
  const views = buildRoomViews(snap, rooms);

  const intro = panel.createDiv({ cls: "studex-rooms-intro" });
  const total = snap?.agents.length ?? 0;
  const blocked = views.reduce((n, v) => n + v.counts.blocked, 0);
  intro.createSpan({
    text: state.serverRunning
      ? `${rooms.length} companies · ${total} agents${blocked ? ` · ${blocked} need you` : ""}`
      : "Start the session to see agents in their rooms.",
  });
  const setupBtn = intro.createEl("button", {
    text: "Set up wiki",
    cls: "studex-room-btn",
    attr: { type: "button", title: `Create missing folders and notes under ${wikiRoot}` },
  });
  setupBtn.addEventListener("click", () => {
    void scaffoldWiki(host.app, wikiRoot, rooms)
      .then(({ created }) => {
        new Notice(
          created.length > 0
            ? `Wiki ready: ${created.length} new notes under ${wikiRoot}.`
            : "Wiki already set up. Nothing was changed."
        );
      })
      .catch((err: unknown) => {
        new Notice(`Wiki setup failed: ${err instanceof Error ? err.message : String(err)}`);
      });
  });

  const grid = panel.createDiv({ cls: "studex-rooms-grid" });
  for (const view of views) {
    renderRoomCard(host, grid, view, state, wikiRoot);
  }
}

function renderRoomCard(
  host: DashboardTabHost,
  grid: HTMLElement,
  view: RoomView,
  state: CoordinatorState,
  wikiRoot: string
): void {
  const { room, counts } = view;
  const isUnassigned = room.id === UNASSIGNED_ROOM_ID;
  const card = grid.createDiv({
    cls: `studex-room is-${view.agents.length > 0 ? view.status : "empty"}`,
    attr: { "data-room": room.id },
  });

  const head = card.createDiv({ cls: "studex-room-head" });
  head.createSpan({ cls: "studex-room-name", text: room.name });
  if (!isUnassigned) {
    const computer = describeComputer(room.computer);
    const chip = head.createEl("button", {
      cls: `studex-room-computer is-${computer.kind}`,
      text: computer.label,
      attr: {
        type: "button",
        title: computer.kind === "local" ? "Agents run on this machine" : `Open ${computer.label}`,
      },
    });
    setIcon(chip.createSpan({ cls: "studex-room-computer-icon" }), "monitor");
    if (computer.kind !== "local") {
      chip.addEventListener("click", () => {
        window.open(computer.url, "_blank");
      });
    }
  }
  if (room.purpose) {
    card.createDiv({ cls: "studex-room-purpose", text: room.purpose });
  }

  const tally = card.createDiv({ cls: "studex-room-tally" });
  for (const key of ["blocked", "working", "done", "idle"] as const) {
    if (counts[key] > 0) {
      tally.createSpan({ cls: `herdr-mc-pill is-${key}`, text: `${counts[key]} ${key}` });
    }
  }
  if (view.agents.length === 0) {
    tally.createSpan({ cls: "studex-room-empty", text: "No agents in this room yet" });
  }

  const list = card.createDiv({ cls: "studex-room-agents" });
  const panes = state.snapshot?.panes ?? [];
  for (const agent of view.agents) {
    const target = agent.name || agent.pane_id;
    const row = list.createDiv({ cls: `studex-room-agent is-${agent.agent_status}` });
    row.createSpan({ cls: `herdr-mc-pane-dot is-${agent.agent_status}` });
    row.createSpan({ cls: "studex-room-agent-name", text: resolveAgentDisplayLabel(agent, panes) });
    if (agent.agent) {
      row.createSpan({ cls: "herdr-mc-runtime-chip", text: agent.agent });
    }
    const open = row.createEl("button", {
      cls: "clickable-icon herdr-mc-icon-action",
      attr: { type: "button", "aria-label": `Open ${target} in terminal`, title: "Open in terminal" },
    });
    setIcon(open, "terminal");
    open.addEventListener("click", () => {
      void host.openTerminalLeaf({
        agentTarget: target,
        sessionName: state.activeSessionName,
        split: true,
      });
    });
  }

  if (isUnassigned) {
    card.createDiv({
      cls: "studex-room-hint",
      text: "Name an agent with a room prefix (for example sales-claude) to place it.",
    });
    return;
  }

  const actions = card.createDiv({ cls: "studex-room-actions" });
  const addBtn = actions.createEl("button", {
    text: "Add agent",
    cls: "studex-room-btn mod-cta",
    attr: { type: "button" },
  });
  addBtn.addEventListener("click", () => {
    host.openSpawnModal(undefined, false, room.id);
  });

  const wikiBtn = actions.createEl("button", {
    text: "Wiki",
    cls: "studex-room-btn",
    attr: { type: "button", title: "Open this room's wiki page" },
  });
  wikiBtn.addEventListener("click", () => {
    const home = wikiPaths(wikiRoot, room).home;
    void host.app.workspace.openLinkText(home, "", false);
  });

  const lead = pickRoomAgent(view);
  const leadTarget = lead ? lead.name || lead.pane_id : "";
  const jobs = card.createDiv({ cls: "studex-room-jobs" });
  for (const job of WIKI_JOBS) {
    if (job.id === "query") {
      continue;
    }
    const btn = jobs.createEl("button", {
      text: job.label,
      cls: "studex-room-btn",
      attr: {
        type: "button",
        title: lead ? `${job.hint} (sent to ${leadTarget})` : "Add an agent to this room first",
      },
    });
    btn.disabled = !lead || !state.serverRunning;
    btn.addEventListener("click", () => {
      void sendRoomJob(host, leadTarget, job.id, view, wikiRoot);
    });
  }

  const ask = card.createDiv({ cls: "studex-room-ask" });
  const input = ask.createEl("textarea", {
    cls: "studex-room-input",
    attr: {
      rows: "2",
      placeholder: lead ? `Ask ${room.name} (goes to ${leadTarget})` : "Add an agent to ask this room",
      "data-room-input": room.id,
    },
  });
  input.value = roomDrafts.get(room.id) ?? "";
  input.disabled = !lead || !state.serverRunning;
  input.addEventListener("input", () => {
    roomDrafts.set(room.id, input.value);
  });
  const sendBtn = ask.createEl("button", {
    cls: "clickable-icon herdr-mc-icon-action",
    attr: { type: "button", "aria-label": "Send to room", title: "Send (answer goes into the wiki)" },
  });
  setIcon(sendBtn, "send");
  sendBtn.disabled = input.disabled;
  sendBtn.addEventListener("click", () => {
    const question = input.value.trim();
    if (!question) {
      return;
    }
    void sendRoomJob(host, leadTarget, "query", view, wikiRoot, question).then((ok) => {
      if (ok) {
        roomDrafts.delete(room.id);
        input.value = "";
      }
    });
  });
}

async function sendRoomJob(
  host: DashboardTabHost,
  target: string,
  job: WikiJob,
  view: RoomView,
  wikiRoot: string,
  question = ""
): Promise<boolean> {
  if (!target) {
    new Notice(`Add an agent to ${view.room.name} first.`);
    return false;
  }
  return host.promptSingleAgent(target, wikiJobPrompt(job, view.room, wikiRoot, question));
}
