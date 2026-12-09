#!/usr/bin/env python3
"""Studex Crew: one research run, end to end.

  intake   links from inbox/links.txt (one URL per line) plus the goal you pass
  plan     chief splits the goal into lanes (JSON)
  fan-out  one scout per lane, in parallel; the orchestrator writes inbox/<run>/<slug>.md
  join     writer runs only after every scout has finished; drafts/<date>-<run>.md
  gate     qa.py checks every claim against its fetched page with the verifier seat
  approve  passes go to verified/, a summary goes to approve/ and to the notify command

Every step is appended to board.log; every model call to ledger.csv via cfo.py.

Usage:
  run.py "goal in plain words" [--links URL ...] [--crew-dir DIR] [--dry-plan]
Exit codes: 0 verified, 1 QA failed, 2 budget cap hit, 3 a seat failed.
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import re
import shutil
import subprocess
import sys
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from cfo import CFO, BudgetExceeded, SeatFailed  # noqa: E402
import qa  # noqa: E402

URL_RE = re.compile(r"https?://[^\s<>\"')\]]+")


class Board:
    def __init__(self, path: Path, run_id: str):
        self.path, self.run_id = path, run_id

    def log(self, step: str, detail: str) -> None:
        line = f"{dt.datetime.now().isoformat(timespec='seconds')} {self.run_id} {step}: {detail}\n"
        with self.path.open("a", encoding="utf-8") as fh:
            fh.write(line)
        print(line, end="")


def slugify(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")[:40] or "lane"


def read_links(crew: Path, extra: list[str]) -> list[str]:
    links: list[str] = []
    f = crew / "inbox" / "links.txt"
    if f.exists():
        links += URL_RE.findall(f.read_text(encoding="utf-8"))
    links += [u for u in extra if URL_RE.fullmatch(u)]
    seen, out = set(), []
    for u in links:
        if u not in seen:
            seen.add(u)
            out.append(u)
    return out


def parse_lanes(reply: str, links: list[str], max_lanes: int) -> list[dict]:
    m = re.search(r"\{.*\}", reply, re.S)
    lanes = []
    if m:
        try:
            data = json.loads(m.group(0))
            for lane in data.get("lanes", [])[:max_lanes]:
                q = str(lane.get("question", "")).strip()
                if q:
                    lanes.append({
                        "slug": slugify(str(lane.get("slug") or q)),
                        "question": q,
                        "links": [u for u in lane.get("links", []) if isinstance(u, str) and URL_RE.fullmatch(u)],
                    })
        except ValueError:
            pass
    if not lanes:  # chief misbehaved: one lane per link is a safe plan
        lanes = [{"slug": slugify(u.split("//", 1)[-1]), "question": f"What does {u} say that matters to the goal?",
                  "links": [u]} for u in links[:max_lanes]]
    used = set()
    for lane in lanes:  # unique slugs so no lane can overwrite another
        base, n = lane["slug"], 2
        while lane["slug"] in used:
            lane["slug"] = f"{base}-{n}"
            n += 1
        used.add(lane["slug"])
    return lanes


def notify(cfg: dict, message: str) -> None:
    spec = cfg.get("notify") or {}
    cmd = spec.get("cmd") or []
    if not cmd:
        return
    stdin = spec.get("stdin", True)
    args = cmd if stdin else [p.replace("{message}", message) for p in cmd]
    try:
        subprocess.run(args, input=message if stdin else None, stdin=None if stdin else subprocess.DEVNULL,
                       text=True, timeout=60, capture_output=True)
    except (OSError, subprocess.TimeoutExpired) as exc:
        print(f"notify failed: {exc}", file=sys.stderr)


def check_seats(seats: dict) -> str | None:
    w, v = seats.get("writer", {}), seats.get("verifier", {})
    if w.get("provider") and w.get("provider") == v.get("provider"):
        return (f"writer and verifier share provider '{w['provider']}'. The verifier must not share the "
                "writer's blind spots: put it on a different provider in crew.json.")
    return None


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("goal")
    ap.add_argument("--links", nargs="*", default=[])
    ap.add_argument("--crew-dir", type=Path, default=HERE)
    ap.add_argument("--dry-plan", action="store_true", help="plan only, then stop")
    args = ap.parse_args(argv)

    crew = args.crew_dir.resolve()
    cfg = json.loads((crew / "crew.json").read_text(encoding="utf-8"))
    problem = check_seats(cfg["seats"])
    if problem:
        print(problem, file=sys.stderr)
        return 3

    today = dt.date.today().isoformat()
    run_id = f"{dt.datetime.now():%H%M%S}-{uuid.uuid4().hex[:4]}"
    for d in ("inbox", "drafts", "verified", "approve"):
        (crew / d).mkdir(exist_ok=True)
    board = Board(crew / "board.log", run_id)
    cfo = CFO(cfg["budget"], cfg["seats"], crew / "ledger.csv", run_id, cwd=crew)
    charter = (crew / "AGENTS.md").read_text(encoding="utf-8")
    seat = {name: (crew / "seats" / f"{name}.md").read_text(encoding="utf-8")
            for name in ("chief", "scout", "writer", "verifier")}
    max_lanes = int(cfg["budget"].get("max_lanes", 3))

    try:
        links = read_links(crew, args.links)
        board.log("intake", f"goal={args.goal!r} links={len(links)}")

        plan_prompt = (f"{charter}\n\n{seat['chief'].replace('{max_lanes}', str(max_lanes))}\n\n"
                       f"GOAL: {args.goal}\n\nLINKS:\n" + ("\n".join(links) or "(none)"))
        lanes = parse_lanes(cfo.call("chief", "plan", plan_prompt), links, max_lanes)
        if not lanes:
            board.log("plan", "no lanes (no usable plan and no links); stopping")
            return 3
        board.log("plan", ", ".join(f"{l['slug']}({len(l['links'])} links)" for l in lanes))
        if args.dry_plan:
            print(json.dumps(lanes, indent=2))
            return 0

        lane_dir = crew / "inbox" / run_id
        lane_dir.mkdir(parents=True)

        def scout(lane: dict) -> Path:
            prompt = (f"{charter}\n\n{seat['scout']}\n\nGOAL: {args.goal}\nLANE: {lane['question']}\nLINKS:\n"
                      + ("\n".join(lane["links"]) or "(search for sources)"))
            out = lane_dir / f"{lane['slug']}.md"
            out.write_text(cfo.call("scout", lane["slug"], prompt) + "\n", encoding="utf-8")
            return out

        with ThreadPoolExecutor(max_workers=len(lanes)) as pool:
            reports = list(pool.map(scout, lanes))  # join: waits for every scout; any error stops the run
        board.log("fan-out", f"{len(reports)} scout reports in inbox/{run_id}/")

        body = "\n\n".join(f"<!-- report {p.name} -->\n{p.read_text(encoding='utf-8')}" for p in reports)
        draft = crew / "drafts" / f"{today}-{run_id}.md"
        draft.write_text(cfo.call("writer", "draft", f"{charter}\n\n{seat['writer']}\n\nGOAL: {args.goal}\n\n{body}")
                         + "\n", encoding="utf-8")
        board.log("join", f"draft {draft.relative_to(crew)} ({len(qa.claims(draft.read_text()))} sourced claims)")

        ok, results = qa.check(draft, cfo, seat["verifier"])
        passed = sum(r["verdict"] == "PASS" for r in results)
        (crew / "drafts" / f"{draft.stem}.qa.md").write_text(qa.report(results) + "\n", encoding="utf-8")
        board.log("gate", f"{passed}/{len(results)} claims passed -> {'VERIFIED' if ok else 'FAILED'}")
        if ok:
            shutil.copy2(draft, crew / "verified" / draft.name)

        summary = (f"Crew run {run_id} ({today}): {args.goal}\n"
                   f"{'VERIFIED' if ok else 'NOT VERIFIED'}: {passed}/{len(results)} claims passed. "
                   f"Spent about ${cfo.spent:.4f} in {cfo.tasks} model calls.\n"
                   f"Draft: drafts/{draft.name}  QA: drafts/{draft.stem}.qa.md\n"
                   "Reply 'ship' to publish or 'redo' to run again.")
        (crew / "approve" / f"{draft.stem}.md").write_text(summary + "\n", encoding="utf-8")
        board.log("approve", "summary written to approve/ and sent to notify")
        notify(cfg, summary)
        return 0 if ok else 1
    except BudgetExceeded as exc:
        board.log("budget", f"STOPPED: {exc}")
        return 2
    except SeatFailed as exc:
        board.log("seat", f"STOPPED: {exc}")
        return 3


if __name__ == "__main__":
    sys.exit(main())
