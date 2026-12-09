// Studex company rooms: one room per company, each with its own computer and
// its own section of the LLM wiki. Agents are sorted into rooms by their herdr
// workspace label, their name prefix, or the folder they are working in.

import type { AgentInfo, AgentStatus, SessionSnapshot } from "./types";

export interface StudexRoom {
  /** Short slug, also used as the agent name prefix (e.g. "meat" -> "meat-claude"). */
  id: string;
  name: string;
  /** One line on what the room does. */
  purpose: string;
  /** Extra words that put a workspace or agent in this room. */
  match: string[];
  /** Where the room's agents run: "local", "orgo:<computer-id>", or an https URL. */
  computer: string;
  /** Agent that leads the room and receives wiki jobs first. */
  lead: string;
}

export const DEFAULT_ROOMS: StudexRoom[] = [
  {
    id: "meat",
    name: "Studex Meat",
    purpose: "Premium Halaal Wagyu and Ankole beef: store, orders, supply.",
    match: ["studex meat", "studexmeat", "wagyu"],
    computer: "local",
    lead: "",
  },
  {
    id: "markets",
    name: "Global Markets",
    purpose: "B2B commodity trading, Russia-Africa corridor, Project Chronos.",
    match: ["global markets", "sgm", "chronos"],
    computer: "local",
    lead: "",
  },
  {
    id: "agents",
    name: "Super Agents",
    purpose: "Agent SaaS for SME clients and the Dark Factory build floor.",
    match: ["super agents", "dark factory", "hermes"],
    computer: "local",
    lead: "",
  },
  {
    id: "coffee",
    name: "Studex Coffee",
    purpose: "Cafe Noir: women-grown coffee trading, starting in Rwanda.",
    match: ["coffee", "cafe noir", "founders den"],
    computer: "local",
    lead: "",
  },
  {
    id: "sales",
    name: "Sales & Clients",
    purpose: "Call centre for SaaS customers: sales, onboarding and client relationships.",
    match: ["sales", "clients", "call centre", "call center", "crm", "vera"],
    computer: "local",
    lead: "vera",
  },
];

export const UNASSIGNED_ROOM_ID = "unassigned";

export interface RoomStatusCounts {
  working: number;
  blocked: number;
  done: number;
  idle: number;
  unknown: number;
}

export interface RoomView {
  room: StudexRoom;
  agents: AgentInfo[];
  counts: RoomStatusCounts;
  /** Worst status in the room, for the card's colour. */
  status: AgentStatus;
}

function emptyCounts(): RoomStatusCounts {
  return { working: 0, blocked: 0, done: 0, idle: 0, unknown: 0 };
}

function norm(value: string | null | undefined): string {
  return (value ?? "").toLowerCase().replace(/[_]+/g, " ").trim();
}

function pathSegments(value: string | null | undefined): string[] {
  return norm(value)
    .split(/[\\/]+/)
    .map((s) => s.replace(/-/g, " ").trim())
    .filter(Boolean);
}

/** Returns the id of the room an agent belongs to, or UNASSIGNED_ROOM_ID. */
export function roomIdForAgent(
  agent: AgentInfo,
  rooms: readonly StudexRoom[],
  workspaceLabel: string
): string {
  const name = norm(agent.name);
  const ws = norm(workspaceLabel);
  const segments = [...pathSegments(agent.foreground_cwd), ...pathSegments(agent.cwd)];

  // 1. Name prefix wins: "sales-claude", "meat:codex".
  for (const room of rooms) {
    const id = room.id.toLowerCase();
    if (name === id || name.startsWith(`${id}-`) || name.startsWith(`${id}:`)) {
      return room.id;
    }
  }
  // 2. Lead agent by exact name.
  for (const room of rooms) {
    if (room.lead && name === room.lead.toLowerCase()) {
      return room.id;
    }
  }
  // 3. Workspace label or working folder matches the room name or a match word.
  for (const room of rooms) {
    const words = [norm(room.name), ...room.match.map(norm)].filter(Boolean);
    if (words.some((w) => ws === w || ws.includes(w))) {
      return room.id;
    }
    if (words.some((w) => segments.includes(w))) {
      return room.id;
    }
  }
  return UNASSIGNED_ROOM_ID;
}

const STATUS_RANK: Record<AgentStatus, number> = {
  blocked: 4,
  working: 3,
  done: 2,
  idle: 1,
  unknown: 0,
};

/** Sorts every live agent into its room. The unassigned room comes last and only if used. */
export function buildRoomViews(
  snapshot: SessionSnapshot | null,
  rooms: readonly StudexRoom[]
): RoomView[] {
  const views = new Map<string, RoomView>();
  for (const room of rooms) {
    views.set(room.id, { room, agents: [], counts: emptyCounts(), status: "unknown" });
  }
  const unassigned: RoomView = {
    room: {
      id: UNASSIGNED_ROOM_ID,
      name: "Unassigned",
      purpose: "Agents not yet placed in a company room.",
      match: [],
      computer: "",
      lead: "",
    },
    agents: [],
    counts: emptyCounts(),
    status: "unknown",
  };

  const labels = new Map<string, string>();
  for (const ws of snapshot?.workspaces ?? []) {
    labels.set(ws.workspace_id, ws.label);
  }

  for (const agent of snapshot?.agents ?? []) {
    const label = agent.workspace_id ? (labels.get(agent.workspace_id) ?? "") : "";
    const id = roomIdForAgent(agent, rooms, label);
    const view = views.get(id) ?? unassigned;
    view.agents.push(agent);
    const status: AgentStatus = agent.agent_status ?? "unknown";
    view.counts[status] += 1;
    if (STATUS_RANK[status] > STATUS_RANK[view.status]) {
      view.status = status;
    }
  }

  const out = [...views.values()];
  if (unassigned.agents.length > 0) {
    out.push(unassigned);
  }
  return out;
}

/** Picks who gets a room job: the lead if present, else an idle or done agent, else anyone. */
export function pickRoomAgent(view: RoomView): AgentInfo | null {
  if (view.agents.length === 0) {
    return null;
  }
  const lead = view.room.lead.toLowerCase();
  const byLead = lead ? view.agents.find((a) => (a.name ?? "").toLowerCase() === lead) : undefined;
  if (byLead) {
    return byLead;
  }
  return (
    view.agents.find((a) => a.agent_status === "idle" || a.agent_status === "done") ??
    view.agents.find((a) => a.agent_status !== "blocked") ??
    view.agents[0]
  );
}

export type ComputerLink =
  | { kind: "local"; label: string }
  | { kind: "orgo"; label: string; computerId: string; url: string }
  | { kind: "url"; label: string; url: string };

/** Turns a room's computer setting into something the UI can show and open. */
export function describeComputer(computer: string): ComputerLink {
  const raw = (computer ?? "").trim();
  if (!raw || raw.toLowerCase() === "local") {
    return { kind: "local", label: "This machine" };
  }
  if (raw.toLowerCase().startsWith("orgo:")) {
    const computerId = raw.slice(5).trim();
    return {
      kind: "orgo",
      label: computerId ? `Orgo ${computerId.slice(0, 8)}` : "Orgo",
      computerId,
      url: "https://www.orgo.ai/workspaces",
    };
  }
  if (/^https:\/\//i.test(raw)) {
    let host = raw;
    try {
      host = new URL(raw).host;
    } catch {
      // keep raw
    }
    return { kind: "url", label: host, url: raw };
  }
  return { kind: "local", label: raw };
}

/** Validates rooms loaded from settings; falls back to defaults when nothing usable is stored. */
export function sanitizeRooms(raw: unknown): StudexRoom[] {
  if (!Array.isArray(raw)) {
    return DEFAULT_ROOMS.map((r) => ({ ...r, match: [...r.match] }));
  }
  const seen = new Set<string>();
  const rooms: StudexRoom[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") {
      continue;
    }
    const r = item as Partial<StudexRoom>;
    const id = typeof r.id === "string" ? r.id.trim().toLowerCase().replace(/[^a-z0-9-]/g, "") : "";
    if (!id || id === UNASSIGNED_ROOM_ID || seen.has(id)) {
      continue;
    }
    seen.add(id);
    rooms.push({
      id,
      name: typeof r.name === "string" && r.name.trim() ? r.name.trim() : id,
      purpose: typeof r.purpose === "string" ? r.purpose.trim() : "",
      match: Array.isArray(r.match)
        ? r.match.filter((m): m is string => typeof m === "string" && m.trim() !== "").map((m) => m.trim())
        : [],
      computer: typeof r.computer === "string" ? r.computer.trim() : "local",
      lead: typeof r.lead === "string" ? r.lead.trim() : "",
    });
  }
  return rooms.length > 0 ? rooms : DEFAULT_ROOMS.map((r) => ({ ...r, match: [...r.match] }));
}
