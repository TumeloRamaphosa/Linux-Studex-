#!/usr/bin/env python3
"""Mirror the DenchClaw CRM into the Studex wiki (CRM leads, wiki mirrors).

For every company with a deal, or marked as a Client, it writes
  <vault>/<wiki-root>/wiki/sales/clients/<company>.md
and a pipeline board at
  <vault>/<wiki-root>/wiki/sales/pipeline.md

Only the part between the "crm:start" and "crm:end" markers is rewritten.
Call notes and anything agents add outside the markers are kept.
The CRM database is copied before reading, so a running DenchClaw is not locked.

Usage:
  crm-to-wiki.py [--workspace ~/.openclaw-dench/workspace] [--vault ~/StudexVault]
                 [--wiki-root Studex/Wiki]
Needs the duckdb Python package or the duckdb CLI.
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

STAGES = ["Lead", "Discovery Call", "Demo", "Deposit Paid", "Build", "Delivered", "Follow-up"]
START = "<!-- crm:start (synced from DenchClaw, edits here are overwritten) -->"
END = "<!-- crm:end -->"
BLOCK_RE = re.compile(r"<!-- crm:start.*?-->.*?<!-- crm:end -->", re.S)


def query(db: Path, sql: str) -> list[dict]:
    try:
        import duckdb  # type: ignore

        con = duckdb.connect(str(db), read_only=True)
        try:
            cur = con.execute(sql)
            cols = [d[0] for d in cur.description]
            return [dict(zip(cols, row)) for row in cur.fetchall()]
        finally:
            con.close()
    except ImportError:
        out = subprocess.run(
            ["duckdb", "-readonly", "-json", str(db), sql],
            check=True, capture_output=True, text=True,
        ).stdout.strip()
        return json.loads(out) if out else []


def view_exists(db: Path, name: str) -> bool:
    rows = query(db, f"SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_name = '{name}'")
    return bool(rows and int(rows[0]["n"]) > 0)


def slug(text: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", (text or "").lower()).strip("-")
    return s or "unnamed"


def clean(value) -> str:
    if value is None:
        return ""
    return str(value).replace("|", "/").replace("\n", " ").strip()


def money(value) -> str:
    try:
        return f"R{float(value):,.0f}".replace(",", " ")
    except (TypeError, ValueError):
        return clean(value)


def snapshot(db: Path) -> Path:
    tmp = Path(tempfile.mkdtemp(prefix="crm-snap-"))
    shutil.copy2(db, tmp / db.name)
    wal = db.with_name(db.name + ".wal")
    if wal.exists():
        shutil.copy2(wal, tmp / wal.name)
    return tmp / db.name


def load(db: Path):
    companies = {}
    if view_exists(db, "v_company"):
        for r in query(db, "SELECT * FROM v_company"):
            companies[r["entry_id"]] = r
    people = {}
    if view_exists(db, "v_people"):
        for r in query(db, "SELECT * FROM v_people"):
            people[r["entry_id"]] = r
    deals = query(db, "SELECT * FROM v_deal ORDER BY created_at") if view_exists(db, "v_deal") else []
    return companies, people, deals


def company_name(companies: dict, deal: dict) -> str:
    ref = deal.get("Company")
    if ref and ref in companies:
        return clean(companies[ref].get("Company Name")) or "Unnamed company"
    return clean(ref) or "No company"


def contact_name(people: dict, ref) -> str:
    if ref and ref in people:
        p = people[ref]
        name = clean(p.get("Full Name"))
        email = clean(p.get("Email Address"))
        return f"{name} ({email})" if email else name
    return clean(ref)


def deal_rows(deals: list[dict], people: dict) -> list[str]:
    rows = ["| Deal | Stage | Value | Deposit | Next step | Due | Contact | Owner |",
            "|---|---|---|---|---|---|---|---|"]
    for d in deals:
        rows.append("| " + " | ".join([
            clean(d.get("Deal Name")), clean(d.get("Stage")), money(d.get("Value ZAR")),
            money(d.get("Deposit ZAR")), clean(d.get("Next Step")), clean(d.get("Next Step Date")),
            contact_name(people, d.get("Contact")), clean(d.get("Owner Agent")),
        ]) + " |")
    return rows


def client_block(name: str, company: dict | None, deals: list[dict], people: dict, today: str) -> str:
    lines = [START, f"**Synced:** {today}"]
    if company:
        for key in ("Industry", "Website", "Type", "Domain"):
            if clean(company.get(key)):
                lines.append(f"**{key}:** {clean(company.get(key))}")
    lines.append("")
    lines.append("### Deals")
    lines.extend(deal_rows(deals, people) if deals else ["No deals yet."])
    contacts = sorted({contact_name(people, d.get("Contact")) for d in deals if d.get("Contact")})
    if contacts:
        lines += ["", "### Contacts"] + [f"- {c}" for c in contacts]
    lines.append(END)
    return "\n".join(lines)


def write_client(path: Path, name: str, block: str, today: str) -> bool:
    if path.exists():
        old = path.read_text(encoding="utf-8")
        if BLOCK_RE.search(old):
            new = BLOCK_RE.sub(lambda _m: block, old, count=1)
        else:
            new = old.rstrip() + "\n\n" + block + "\n"
        new = re.sub(r"^updated: .*$", f"updated: {today}", new, count=1, flags=re.M)
    else:
        new = (
            f"---\ntype: client\nroom: sales\nsource: denchclaw\nsources: [denchclaw]\nupdated: {today}\n---\n"
            f"# {name}\n\nClient of Studex. Deals and contacts below are synced from the CRM; "
            f"call notes are written by agents.\n\n{block}\n\n## Call notes\n\n## Promises and preferences\n"
        )
        old = ""
    if new != old:
        path.write_text(new, encoding="utf-8")
        return True
    return False


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--workspace", default=os.path.expanduser("~/.openclaw-dench/workspace"))
    ap.add_argument("--vault", default=os.path.expanduser(os.environ.get("STUDEX_VAULT", "~/StudexVault")))
    ap.add_argument("--wiki-root", default="Studex/Wiki")
    args = ap.parse_args()

    db = Path(args.workspace).expanduser() / "workspace.duckdb"
    if not db.exists():
        print(f"No DenchClaw database at {db}", file=sys.stderr)
        return 1
    snap = snapshot(db)
    try:
        companies, people, deals = load(snap)
    finally:
        shutil.rmtree(snap.parent, ignore_errors=True)

    today = dt.date.today().isoformat()
    sales = Path(args.vault).expanduser() / args.wiki_root / "wiki" / "sales"
    clients_dir = sales / "clients"
    clients_dir.mkdir(parents=True, exist_ok=True)

    by_company: dict[str, list[dict]] = {}
    for d in deals:
        by_company.setdefault(company_name(companies, d), []).append(d)
    for c in companies.values():
        if clean(c.get("Type")).lower() == "client":
            by_company.setdefault(clean(c.get("Company Name")) or "Unnamed company", [])
    name_to_company = {clean(c.get("Company Name")): c for c in companies.values()}

    changed = 0
    for name, company_deals in sorted(by_company.items()):
        block = client_block(name, name_to_company.get(name), company_deals, people, today)
        if write_client(clients_dir / f"{slug(name)}.md", name, block, today):
            changed += 1

    board = [f"---\ntype: pipeline\nroom: sales\nsource: denchclaw\nupdated: {today}\n---",
             "# Sales pipeline", "", "Generated from DenchClaw. Edit deals in the CRM, not here.", ""]
    for stage in STAGES + ["(no stage)"]:
        in_stage = [d for d in deals if (clean(d.get("Stage")) or "(no stage)") == stage]
        if not in_stage and stage == "(no stage)":
            continue
        total = sum(float(d.get("Value ZAR") or 0) for d in in_stage if str(d.get("Value ZAR") or "").replace(".", "", 1).isdigit())
        board.append(f"## {stage} ({len(in_stage)}, {money(total)})")
        for d in in_stage:
            cname = company_name(companies, d)
            board.append(f"- [[{slug(cname)}|{cname}]]: {clean(d.get('Deal Name'))}"
                         + (f", next: {clean(d.get('Next Step'))}" if clean(d.get("Next Step")) else ""))
        board.append("")
    (sales / "pipeline.md").write_text("\n".join(board), encoding="utf-8")

    log = Path(args.vault).expanduser() / args.wiki_root / "log.md"
    if log.exists() and changed:
        with log.open("a", encoding="utf-8") as fh:
            fh.write(f"- {dt.datetime.now():%Y-%m-%d %H:%M} sales crm-sync {len(deals)} deals, "
                     f"{len(by_company)} clients, {changed} pages changed\n")
    print(f"Synced {len(deals)} deals into {len(by_company)} client pages ({changed} changed).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
