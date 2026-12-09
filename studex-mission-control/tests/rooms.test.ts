import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_ROOMS,
  UNASSIGNED_ROOM_ID,
  buildRoomViews,
  describeComputer,
  pickRoomAgent,
  roomIdForAgent,
  sanitizeRooms,
} from "../src/domain/rooms";
import { migrateSettings, type AgentInfo, type SessionSnapshot } from "../src/domain/types";
import { lintScoreScript, wikiJobPrompt, wikiPaths } from "../src/services/llm-wiki";
import { RESTRICTED_COMMAND_PLUGIN_IDS } from "../src/bridge/policy";

function agent(over: Partial<AgentInfo>): AgentInfo {
  return {
    pane_id: over.pane_id ?? "w1:p1",
    agent_status: "idle",
    focused: false,
    interactive_ready: true,
    launch_pending: false,
    revision: 1,
    state_change_seq: 1,
    ...over,
  };
}

function snap(agents: AgentInfo[], wsLabel = "Vault"): SessionSnapshot {
  return {
    version: "0.8.2",
    protocol: 20,
    focused_workspace_id: "w1",
    focused_tab_id: null,
    focused_pane_id: null,
    workspaces: [
      {
        workspace_id: "w1", number: 1, label: wsLabel, focused: true,
        pane_count: 1, tab_count: 1, active_tab_id: "t1", agent_status: "idle",
      },
      {
        workspace_id: "w2", number: 2, label: "Global Markets", focused: false,
        pane_count: 1, tab_count: 1, active_tab_id: "t2", agent_status: "idle",
      },
    ],
    tabs: [],
    panes: [],
    layouts: [],
    agents,
  };
}

describe("studex rooms", () => {
  it("places agents by name prefix, lead, workspace and folder", () => {
    const rooms = DEFAULT_ROOMS;
    assert.equal(roomIdForAgent(agent({ name: "sales-claude" }), rooms, ""), "sales");
    assert.equal(roomIdForAgent(agent({ name: "vera" }), rooms, ""), "sales");
    assert.equal(roomIdForAgent(agent({ name: "x" }), rooms, "Global Markets"), "markets");
    assert.equal(
      roomIdForAgent(agent({ name: "x", cwd: "/home/t/Studex Coffee/app" }), rooms, ""),
      "coffee"
    );
    assert.equal(roomIdForAgent(agent({ name: "random" }), rooms, "Vault"), UNASSIGNED_ROOM_ID);
  });

  it("counts statuses and adds an unassigned room only when needed", () => {
    const views = buildRoomViews(
      snap([
        agent({ pane_id: "a", name: "sales-a", agent_status: "working" }),
        agent({ pane_id: "b", name: "sales-b", agent_status: "blocked" }),
        agent({ pane_id: "c", name: "loose" }),
        agent({ pane_id: "d", name: "trader", workspace_id: "w2" }),
      ]),
      DEFAULT_ROOMS
    );
    const sales = views.find((v) => v.room.id === "sales");
    assert.ok(sales);
    assert.equal(sales.agents.length, 2);
    assert.equal(sales.status, "blocked");
    assert.equal(views.find((v) => v.room.id === "markets")?.agents.length, 1);
    assert.equal(views.at(-1)?.room.id, UNASSIGNED_ROOM_ID);
    const empty = buildRoomViews(snap([]), DEFAULT_ROOMS);
    assert.equal(empty.length, DEFAULT_ROOMS.length);
  });

  it("sends room jobs to the lead first, then a free agent", () => {
    const [view] = buildRoomViews(
      snap([
        agent({ pane_id: "a", name: "sales-busy", agent_status: "working" }),
        agent({ pane_id: "b", name: "sales-free", agent_status: "done" }),
      ]),
      DEFAULT_ROOMS
    ).filter((v) => v.room.id === "sales");
    assert.equal(pickRoomAgent(view)?.name, "sales-free");
    view.agents.push(agent({ pane_id: "c", name: "vera", agent_status: "working" }));
    assert.equal(pickRoomAgent(view)?.name, "vera");
  });

  it("reads computers as local, Orgo or a link", () => {
    assert.equal(describeComputer("local").kind, "local");
    assert.equal(describeComputer("").kind, "local");
    const orgo = describeComputer("orgo:abc123456789");
    assert.equal(orgo.kind, "orgo");
    assert.equal(describeComputer("https://vm1.studex.dev").kind, "url");
    assert.equal(describeComputer("http://insecure").kind, "local");
  });

  it("cleans stored rooms and keeps defaults in settings", () => {
    assert.equal(sanitizeRooms(null).length, DEFAULT_ROOMS.length);
    const rooms = sanitizeRooms([
      { id: "Sales!", name: "Sales" },
      { id: "sales", name: "dup" },
      { id: "unassigned" },
      "junk",
    ]);
    assert.deepEqual(rooms.map((r) => r.id), ["sales"]);
    const s = migrateSettings({ wikiRoot: "/Notes/Wiki/" });
    assert.equal(s.wikiRoot, "Notes/Wiki");
    assert.equal(s.rooms.length, DEFAULT_ROOMS.length);
    assert.equal(migrateSettings(null).wikiRoot, "Studex/Wiki");
  });

  it("builds wiki paths and job prompts", () => {
    const sales = DEFAULT_ROOMS.find((r) => r.id === "sales");
    assert.ok(sales);
    const p = wikiPaths("Studex/Wiki/", sales);
    assert.equal(p.raw, "Studex/Wiki/raw/sales");
    assert.equal(p.queue, "Studex/Wiki/wiki/sales/queue.md");
    const prompt = wikiJobPrompt("research", sales, "Studex/Wiki", "");
    assert.match(prompt, /WIKI\.md/);
    assert.match(prompt, /lint-score\.sh/);
    assert.match(wikiJobPrompt("query", sales, "Studex/Wiki", "Who paid?"), /Who paid\?/);
  });

  it("writes a lint score script that runs", async () => {
    const fs = await import("node:fs");
    const os = await import("node:os");
    const path = await import("node:path");
    const { spawnSync } = await import("node:child_process");
    const vault = fs.mkdtempSync(path.join(os.tmpdir(), "studex-wiki-"));
    const root = "Studex/Wiki";
    fs.mkdirSync(path.join(vault, root, "wiki", "sales"), { recursive: true });
    fs.writeFileSync(path.join(vault, root, "lint-score.sh"), lintScoreScript(root));
    fs.writeFileSync(
      path.join(vault, root, "wiki", "sales", "acme.md"),
      "---\nsources: [raw/sales/call1.md]\n---\n# Acme\nSee [[bob]] and [[missing-page]].\n"
    );
    fs.writeFileSync(
      path.join(vault, root, "wiki", "sales", "bob.md"),
      "---\ntype: person\n---\n# Bob\nWorks at [[acme]].\n"
    );
    const hasRg = spawnSync("rg", ["--version"]).status === 0;
    const out = spawnSync("bash", [path.join(root, "lint-score.sh")], { cwd: vault, encoding: "utf8" });
    if (!hasRg) {
      assert.equal(out.status, 2);
      return;
    }
    assert.equal(out.status, 0, out.stderr);
    assert.match(out.stdout, /pages=2 sourced=1 broken_links=1 orphans=0 score=2/);
  });

  it("blocks agents from running this plugin's own commands", () => {
    assert.ok(RESTRICTED_COMMAND_PLUGIN_IDS.has("studex-mission-control"));
  });
});
