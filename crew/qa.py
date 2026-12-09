#!/usr/bin/env python3
"""QA gate: a draft reaches verified/ only if every claim checks out.

For each line ending in <!-- https://... --> it fetches the page, strips HTML,
and asks the verifier seat (a different provider from the writer) for
PASS: "<exact line>" or FAIL. A PASS only counts if that quoted line is
really in the page text; the model's word alone is not enough.

Usage: qa.py DRAFT.md [--crew-dir DIR]     exit 0 = all pass, 1 = any fail
"""
from __future__ import annotations

import argparse
import html
import json
import re
import sys
import urllib.request
from pathlib import Path

CLAIM_RE = re.compile(r"^\s*[-*]\s+(?P<claim>.+?)\s*<!--\s*(?P<url>https?://\S+?)\s*-->\s*$")
MAX_PAGE = 30_000


def claims(text: str) -> list[tuple[str, str]]:
    out = []
    for line in text.splitlines():
        m = CLAIM_RE.match(line)
        if m:
            out.append((m.group("claim").strip(), m.group("url").strip()))
    return out


def page_text(url: str, timeout: int = 20) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (StudexCrewQA)"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw = resp.read(2_000_000).decode(resp.headers.get_content_charset() or "utf-8", errors="replace")
    raw = re.sub(r"(?is)<(script|style|noscript)[^>]*>.*?</\1>", " ", raw)
    raw = re.sub(r"(?s)<[^>]+>", "\n", raw)
    lines = [re.sub(r"\s+", " ", html.unescape(ln)).strip() for ln in raw.splitlines()]
    return "\n".join(ln for ln in lines if ln)


def norm(s: str) -> str:
    s = s.replace("’", "'").replace("‘", "'").replace("“", '"').replace("”", '"')
    return re.sub(r"\s+", " ", s).strip().lower()


def quote_in_page(quote: str, page: str) -> bool:
    q = norm(quote).strip(' ".')
    return len(q) >= 12 and q in norm(page)


def parse_verdict(reply: str) -> tuple[str, str]:
    for line in reply.strip().splitlines()[::-1] + reply.strip().splitlines():
        m = re.match(r'^\s*PASS:\s*"?(.*?)"?\s*$', line)
        if m:
            return "PASS", m.group(1)
        m = re.match(r"^\s*FAIL:\s*(.*)$", line)
        if m:
            return "FAIL", m.group(1)
    return "FAIL", "verifier reply had no PASS or FAIL line"


def check(draft: Path, cfo, verifier_prompt: str, fetch=page_text) -> tuple[bool, list[dict]]:
    results = []
    pages: dict[str, str | Exception] = {}
    for i, (claim, url) in enumerate(claims(draft.read_text(encoding="utf-8")), 1):
        if url not in pages:
            try:
                pages[url] = fetch(url)
            except Exception as exc:  # noqa: BLE001 - any fetch failure fails the claim
                pages[url] = exc
        page = pages[url]
        if isinstance(page, Exception):
            results.append({"claim": claim, "url": url, "verdict": "FAIL", "why": f"page unreadable: {page}"})
            continue
        prompt = f"{verifier_prompt}\n\nCLAIM: {claim}\n\nPAGE TEXT ({url}):\n{page[:MAX_PAGE]}"
        verdict, detail = parse_verdict(cfo.call("verifier", f"qa-{i}", prompt))
        if verdict == "PASS" and not quote_in_page(detail, page):
            verdict, detail = "FAIL", f'quoted line not found in page: "{detail[:200]}"'
        results.append({"claim": claim, "url": url, "verdict": verdict, "why": detail})
    ok = bool(results) and all(r["verdict"] == "PASS" for r in results)
    if not results:
        results.append({"claim": "(none)", "url": "", "verdict": "FAIL", "why": "draft has no sourced claims"})
    return ok, results


def report(results: list[dict]) -> str:
    lines = ["| # | Verdict | Claim | Source | Why |", "|---|---|---|---|---|"]
    for i, r in enumerate(results, 1):
        lines.append(f"| {i} | {r['verdict']} | {r['claim'][:120]} | {r['url']} | {r['why'][:160]} |")
    return "\n".join(lines)


def main() -> int:
    from cfo import CFO

    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("draft", type=Path)
    ap.add_argument("--crew-dir", type=Path, default=Path(__file__).resolve().parent)
    args = ap.parse_args()
    cfg = json.loads((args.crew_dir / "crew.json").read_text(encoding="utf-8"))
    cfo = CFO(cfg["budget"], cfg["seats"], args.crew_dir / "ledger.csv", f"qa-{args.draft.stem}")
    ok, results = check(args.draft, cfo, (args.crew_dir / "seats" / "verifier.md").read_text(encoding="utf-8"))
    print(report(results))
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
