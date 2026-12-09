#!/usr/bin/env python3
"""Studex Door: talk to the agents on this VM from Claude (or any MCP client).

Runs an MCP server on 127.0.0.1 that a tunnel exposes at a secret URL. Add that
URL as a custom connector in claude.ai and you can, from any chat:
  - list the agents installed on this machine
  - ask one agent (Hermes, OpenClaw, Vera, Claude Code, Codex) or all of them
  - run a shell command on the VM (only if STUDEX_DOOR_ALLOW_SHELL=1)
  - search and read the Studex wiki
Every exchange is saved to the wiki under raw/<room>/ so nothing said is lost.

The same file is the `studex` command on the VM:
  studex agents                      list agents
  studex ask hermes "message"        ask one agent
  studex ask all "message"           ask every agent
  studex status                      machine and agent status
  studex serve                       run the MCP server (used by `studex door up`)
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import re
import secrets
import shutil
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HOME = Path(os.environ.get("STUDEX_DOOR_HOME", Path.home() / ".studex-door"))
VAULT = Path(os.path.expanduser(os.environ.get("STUDEX_VAULT", "~/StudexVault")))
WIKI_ROOT = os.environ.get("STUDEX_WIKI_ROOT", "Studex/Wiki")
MAX_OUTPUT = 20_000

# How each agent is called. "{message}" is replaced by the message; with
# "stdin": true the message is piped in instead. Override or add agents in
# ~/.studex-door/agents.json using the same shape.
DEFAULT_AGENTS: dict[str, dict] = {
    "hermes": {
        "cmd": ["hermes", "chat", "--query-file", "-", "--quiet"],
        "stdin": True,
        "room": "agents",
        "about": "Hermes Agent (oh-my-hermes)",
    },
    "openclaw": {
        "cmd": ["openclaw", "agent", "--agent", "main", "--message", "{message}"],
        "room": "agents",
        "about": "OpenClaw main agent",
    },
    "vera": {
        "cmd": ["openclaw", "--profile", "dench", "agent", "--agent", "main", "--message", "{message}"],
        "room": "sales",
        "about": "Vera, DenchClaw CRM agent (Sales & Clients)",
    },
    "claude": {
        "cmd": ["claude", "-p", "{message}"],
        "room": "agents",
        "about": "Claude Code, headless",
    },
    "codex": {
        "cmd": ["codex", "exec", "{message}"],
        "room": "agents",
        "about": "Codex CLI, headless",
    },
}


def load_agents() -> dict[str, dict]:
    agents = {k: dict(v) for k, v in DEFAULT_AGENTS.items()}
    custom = HOME / "agents.json"
    if custom.exists():
        try:
            data = json.loads(custom.read_text(encoding="utf-8"))
            for name, spec in data.items():
                if isinstance(spec, dict) and isinstance(spec.get("cmd"), list) and spec["cmd"]:
                    agents[name.lower()] = spec
        except (OSError, ValueError) as exc:
            print(f"studex: ignoring {custom}: {exc}", file=sys.stderr)
    return agents


def installed(spec: dict) -> bool:
    return shutil.which(spec["cmd"][0]) is not None


def available_agents() -> dict[str, dict]:
    return {n: s for n, s in load_agents().items() if installed(s)}


def clip(text: str) -> str:
    text = text.strip()
    if len(text) > MAX_OUTPUT:
        return text[:MAX_OUTPUT] + f"\n... ({len(text) - MAX_OUTPUT} more characters cut)"
    return text


def save_exchange(room: str, who: str, message: str, reply: str) -> None:
    """Appends the exchange to today's door transcript in the wiki's raw folder."""
    try:
        folder = VAULT / WIKI_ROOT / "raw" / (room or "agents")
        folder.mkdir(parents=True, exist_ok=True)
        now = dt.datetime.now()
        path = folder / f"door-{now:%Y-%m-%d}.md"
        new = not path.exists()
        with path.open("a", encoding="utf-8") as fh:
            if new:
                fh.write(f"---\ntype: transcript\nroom: {room}\nsource: studex-door\ndate: {now:%Y-%m-%d}\n---\n"
                         f"# Studex Door transcript {now:%Y-%m-%d}\n")
            fh.write(f"\n## {now:%H:%M} to {who}\n\n**Asked:** {message}\n\n**Reply:**\n\n{reply}\n")
    except OSError as exc:
        print(f"studex: could not save transcript: {exc}", file=sys.stderr)


def ask(agent: str, message: str, timeout: int = 600) -> str:
    agents = load_agents()
    name = agent.lower().strip()
    spec = agents.get(name)
    if spec is None:
        return f"Unknown agent '{agent}'. Known: {', '.join(sorted(agents))}."
    if not installed(spec):
        return f"Agent '{name}' is not installed on this machine ({spec['cmd'][0]} not found)."
    stdin = spec.get("stdin", False)
    cmd = [part.replace("{message}", message) if not stdin else part for part in spec["cmd"]]
    try:
        proc = subprocess.run(
            cmd,
            input=message if stdin else None,
            stdin=None if stdin else subprocess.DEVNULL,
            capture_output=True,
            text=True,
            timeout=timeout,
            cwd=str(VAULT) if VAULT.exists() else None,
        )
        reply = proc.stdout.strip()
        if proc.returncode != 0:
            reply = (reply + "\n" if reply else "") + f"[exit {proc.returncode}] {proc.stderr.strip()[-2000:]}"
        reply = clip(reply or "(no output)")
    except subprocess.TimeoutExpired:
        reply = f"'{name}' did not answer within {timeout} seconds."
    save_exchange(spec.get("room", "agents"), name, message, reply)
    return reply


def ask_all(message: str, timeout: int = 600) -> dict[str, str]:
    agents = available_agents()
    if not agents:
        return {}
    with ThreadPoolExecutor(max_workers=len(agents)) as pool:
        futures = {name: pool.submit(ask, name, message, timeout) for name in agents}
        return {name: f.result() for name, f in futures.items()}


def run_shell(command: str, timeout: int = 120) -> str:
    if os.environ.get("STUDEX_DOOR_ALLOW_SHELL") != "1":
        return "Shell is off on this machine. Start the door with STUDEX_DOOR_ALLOW_SHELL=1 to allow it."
    try:
        proc = subprocess.run(["bash", "-lc", command], stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=timeout)
    except subprocess.TimeoutExpired:
        return f"Command did not finish within {timeout} seconds."
    out = proc.stdout + (("\n" + proc.stderr) if proc.stderr else "")
    result = clip(f"[exit {proc.returncode}]\n{out}")
    save_exchange("agents", "vm-shell", f"$ {command}", result)
    return result


def status() -> str:
    lines = []
    for label, cmd in (("host", ["hostname"]), ("uptime", ["uptime", "-p"]), ("disk", ["df", "-h", "/"]),
                       ("memory", ["free", "-h"])):
        try:
            out = subprocess.run(cmd, capture_output=True, text=True, timeout=5).stdout.strip()
        except (OSError, subprocess.TimeoutExpired):
            out = "n/a"
        lines.append(f"{label}: {out}")
    agents = load_agents()
    lines.append("agents:")
    for name, spec in sorted(agents.items()):
        lines.append(f"  {name:9} {'ready' if installed(spec) else 'not installed':14} {spec.get('about', '')}")
    lines.append(f"wiki: {VAULT / WIKI_ROOT} ({'found' if (VAULT / WIKI_ROOT).exists() else 'missing'})")
    lines.append(f"shell tool: {'on' if os.environ.get('STUDEX_DOOR_ALLOW_SHELL') == '1' else 'off'}")
    return "\n".join(lines)


def wiki_path(rel: str) -> Path | None:
    base = (VAULT / WIKI_ROOT).resolve()
    target = (base / rel).resolve()
    return target if target == base or base in target.parents else None


def search_wiki(query: str, limit: int = 40) -> str:
    base = VAULT / WIKI_ROOT
    if not base.exists():
        return f"No wiki at {base}."
    if shutil.which("rg"):
        cmd = ["rg", "-n", "-i", "-F", "--max-columns", "300", "-g", "*.md", query, str(base)]
    else:
        cmd = ["grep", "-rni", "-F", "--include=*.md", query, str(base)]
    out = subprocess.run(cmd, capture_output=True, text=True, timeout=30).stdout
    lines = [ln.replace(str(base) + "/", "") for ln in out.splitlines()[:limit]]
    return "\n".join(lines) or "No matches."


def read_wiki(path: str) -> str:
    target = wiki_path(path)
    if target is None:
        return "That path is outside the wiki."
    if not target.is_file():
        return f"No file at {path}."
    return clip(target.read_text(encoding="utf-8", errors="replace"))


# --------------------------------------------------------------------------- MCP


def build_server(port: int, path: str):
    from mcp.server.fastmcp import FastMCP
    from mcp.server.transport_security import TransportSecuritySettings

    mcp = FastMCP(
        "studex-door",
        instructions=(
            "Studex Door reaches the agents on one Studex machine. Use list_agents first, then "
            "ask_agent or ask_all_agents. Replies are saved to the Studex wiki."
        ),
        host="127.0.0.1",
        port=port,
        streamable_http_path=path,
        stateless_http=True,
        json_response=True,
        # The tunnel rewrites Host; the secret path is what keeps strangers out.
        transport_security=TransportSecuritySettings(enable_dns_rebinding_protection=False),
    )

    @mcp.tool()
    def list_agents() -> str:
        """Lists the agents on this machine and whether each is installed."""
        return status()

    @mcp.tool()
    def ask_agent(agent: str, message: str, timeout_seconds: int = 600) -> str:
        """Sends a message to one agent on this machine (hermes, openclaw, vera, claude, codex, or a
        custom one) and returns its reply. The exchange is saved to the wiki."""
        return ask(agent, message, max(10, min(timeout_seconds, 1800)))

    @mcp.tool()
    def ask_all_agents(message: str, timeout_seconds: int = 600) -> str:
        """Sends the same message to every installed agent at once and returns each reply."""
        replies = ask_all(message, max(10, min(timeout_seconds, 1800)))
        if not replies:
            return "No agents are installed on this machine."
        return "\n\n".join(f"### {name}\n{reply}" for name, reply in replies.items())

    @mcp.tool()
    def vm_command(command: str, timeout_seconds: int = 120) -> str:
        """Runs a bash command on this machine and returns its output. Only works if the machine's
        owner turned the shell on."""
        return run_shell(command, max(5, min(timeout_seconds, 900)))

    @mcp.tool()
    def wiki_search(query: str) -> str:
        """Searches the Studex wiki on this machine (plain text, case-insensitive)."""
        return search_wiki(query)

    @mcp.tool()
    def wiki_read(path: str) -> str:
        """Reads one wiki file, given its path inside the wiki (for example wiki/sales/pipeline.md)."""
        return read_wiki(path)

    return mcp


def secret_path() -> str:
    HOME.mkdir(parents=True, exist_ok=True)
    f = HOME / "secret"
    if not f.exists():
        f.write_text(secrets.token_urlsafe(24), encoding="utf-8")
        f.chmod(0o600)
    token = re.sub(r"[^A-Za-z0-9_-]", "", f.read_text(encoding="utf-8").strip())
    return f"/{token}/mcp"


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="studex", description="Talk to the agents on this Studex machine.")
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("agents", help="list agents")
    sub.add_parser("status", help="machine and agent status")
    a = sub.add_parser("ask", help="ask an agent, or 'all'")
    a.add_argument("agent")
    a.add_argument("message", nargs="+")
    a.add_argument("--timeout", type=int, default=600)
    s = sub.add_parser("serve", help="run the MCP server")
    s.add_argument("--port", type=int, default=int(os.environ.get("STUDEX_DOOR_PORT", "8765")))
    sub.add_parser("path", help="print the secret MCP path")
    args = ap.parse_args(argv)

    if args.cmd in ("agents", "status"):
        print(status())
    elif args.cmd == "ask":
        message = " ".join(args.message)
        if args.agent.lower() == "all":
            replies = ask_all(message, args.timeout)
            if not replies:
                print("No agents are installed on this machine.")
                return 1
            for name, reply in replies.items():
                print(f"=== {name} ===\n{reply}\n")
        else:
            print(ask(args.agent, message, args.timeout))
    elif args.cmd == "path":
        print(secret_path())
    elif args.cmd == "serve":
        build_server(args.port, secret_path()).run(transport="streamable-http")
    return 0


if __name__ == "__main__":
    sys.exit(main())
