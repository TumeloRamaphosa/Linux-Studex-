"""Agent Central in the Studex OS: Robusca's daily filing, the founder's approvals inbox, open PRs.

Reads Robusca's Agent Central page in Notion (the latest dated section: what was done, what is
pending, the owner decisions) and the open pull requests on GitHub, and serves them to the
Agent Central app and to agents over MCP. The founder answers each owner decision Yes / No /
Later; the answer is kept here and written back to the same Notion page, so Robusca reads it on
her next pass. Robusca also appears as an agent in her room, with her last filing as her status.

Settings (environment, or keys on the /secrets page):
  NOTION_TOKEN                 Notion internal-integration token with access to the page
  STUDEX_AGENT_CENTRAL_PAGE    the Agent Central page id (kept out of this public repo)
  GITHUB_TOKEN                 optional; without it public repos are read at GitHub's anonymous limit
  STUDEX_GITHUB_REPOS          comma list, default TumeloRamaphosa/Linux-Studex-

Security: reading needs the view key; answering a decision needs the admin key (same rule and
lockout as /secrets). Nothing here sends, spends, merges or deploys.
"""
import hashlib
import json
import os
import re
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path

from starlette.requests import Request
from starlette.responses import JSONResponse

import secrets_vault

NOTION = os.environ.get("STUDEX_NOTION_API", "https://api.notion.com/v1")  # override only for tests
NOTION_VERSION = "2022-06-28"
GITHUB = os.environ.get("STUDEX_GITHUB_API", "https://api.github.com")  # override only for tests
SECTION_RE = re.compile(r"(daily summary|end-of-day filing|daily breakdown|agent central review)", re.I)
ANSWERS = ("yes", "no", "later")
CACHE_NOTION, CACHE_GITHUB = 120, 300
FRESH_HOURS = 26
NO_STORE = {"Cache-Control": "no-store"}

_lock = threading.Lock()
_cache: dict[str, tuple[float, object]] = {}
_db = None


def _page_id():
    return os.environ.get("STUDEX_AGENT_CENTRAL_PAGE") or secrets_vault.get_secret("STUDEX_AGENT_CENTRAL_PAGE")


def _repos():
    return [r.strip() for r in os.environ.get("STUDEX_GITHUB_REPOS", "TumeloRamaphosa/Linux-Studex-").split(",") if r.strip()]


def _cached(key, ttl, fn):
    now = time.time()
    with _lock:
        hit = _cache.get(key)
        if hit and now - hit[0] < ttl:
            return hit[1]
    val = fn()
    with _lock:
        _cache[key] = (now, val)
    return val


def _http(url, headers=None, data=None, method=None, timeout=15):
    req = urllib.request.Request(url, data=json.dumps(data).encode() if data is not None else None,
                                 headers={"Content-Type": "application/json", **(headers or {})}, method=method)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.load(r)


# ------------------------------------------------------------------ Notion ----

def _notion_headers():
    tok = secrets_vault.get_secret("NOTION_TOKEN")
    if not tok:
        raise RuntimeError("NOTION_TOKEN is not set (add it on the /secrets page)")
    return {"Authorization": f"Bearer {tok}", "Notion-Version": NOTION_VERSION}


def _blocks(page_id):
    out, cursor = [], None
    for _ in range(50):  # up to 5,000 top-level blocks
        q = f"?page_size=100" + (f"&start_cursor={cursor}" if cursor else "")
        d = _http(f"{NOTION}/blocks/{page_id}/children{q}", _notion_headers())
        for b in d.get("results", []):
            t = b.get("type")
            rich = (b.get(t) or {}).get("rich_text") or []
            out.append((t, "".join(x.get("plain_text", "") for x in rich).strip()))
        if not d.get("has_more"):
            break
        cursor = d.get("next_cursor")
    return out


def _clean(s):
    return s.strip().strip(".").strip().strip('"“”').strip()


def parse_filing(blocks):
    """Latest dated section: heading, labelled bullets, and the owner decisions split into items."""
    starts = [i for i, (t, x) in enumerate(blocks) if t in ("heading_1", "heading_2") and SECTION_RE.search(x)]
    if not starts:
        return None
    i = starts[-1]
    heading = blocks[i][1]
    body = []
    for t, x in blocks[i + 1:]:
        if t in ("heading_1", "heading_2"):
            break
        if x:
            body.append(x)
    items, decisions = [], []
    for x in body:
        m = re.match(r"^([A-Z][A-Za-z ,/&-]{2,40}):\s*(.+)$", x, re.S)
        label, text = (m.group(1).strip(), m.group(2).strip()) if m else ("", x)
        if label.lower().startswith("owner decision") or label.lower().startswith("decisions for"):
            for part in re.split(r";\s*", text):
                part = re.sub(r"\s+yes(?=[\"“”]|\s*$)", "", part.strip(), flags=re.I)   # 'lock drive folders yes' -> the decision itself
                part = _clean(re.sub(r"[\"“”]", "", part))
                if part:
                    decisions.append(part)
        else:
            items.append({"label": label, "text": text})
    date = re.search(r"\d{4}-\d{2}-\d{2}", heading)
    return {"heading": heading, "date": date.group(0) if date else None, "items": items,
            "decisions": [{"id": hashlib.sha1(f"{heading}|{d}".encode()).hexdigest()[:12], "text": d} for d in decisions]}


def _robusca():
    pid = _page_id()
    if not pid:
        raise RuntimeError("STUDEX_AGENT_CENTRAL_PAGE is not set")
    return parse_filing(_blocks(pid))


# ------------------------------------------------------------------ GitHub ----

def _prs():
    tok = secrets_vault.get_secret("GITHUB_TOKEN")
    h = {"Accept": "application/vnd.github+json", "User-Agent": "studex-os"}
    if tok:
        h["Authorization"] = f"Bearer {tok}"
    out = []
    for repo in _repos():
        for p in _http(f"{GITHUB}/repos/{repo}/pulls?state=open&per_page=50", h):
            out.append({"repo": repo, "number": p["number"], "title": p["title"][:120], "draft": p.get("draft", False),
                        "author": (p.get("user") or {}).get("login"), "updated": p.get("updated_at"),
                        "url": p.get("html_url")})
    return sorted(out, key=lambda p: p["number"])


# --------------------------------------------------------------- decisions ----

def _store():
    global _db
    if _db is None:
        import sqlite3
        path = Path(os.environ.get("STUDEX_DB", Path(__file__).resolve().parent / "rooms.db"))
        _db = sqlite3.connect(path, check_same_thread=False)
        _db.execute("CREATE TABLE IF NOT EXISTS decisions (id TEXT PRIMARY KEY, text TEXT, answer TEXT, note TEXT, "
                    "at REAL, written INTEGER DEFAULT 0, error TEXT)")
        _db.commit()
    return _db


def _answers():
    with _lock:
        rows = _store().execute("SELECT id, answer, note, at, written, error FROM decisions").fetchall()
    return {r[0]: {"answer": r[1], "note": r[2], "at": r[3], "written": bool(r[4]), "error": r[5]} for r in rows}


def _write_back(text, answer, note):
    pid = _page_id()
    stamp = time.strftime("%Y-%m-%d %H:%M", time.gmtime(time.time() + 2 * 3600)) + " SAST"
    line = f"Founder decision via Studex OS — {stamp}: {text} → {answer.upper()}" + (f" — {note}" if note else "")
    _http(f"{NOTION}/blocks/{pid}/children", _notion_headers(), method="PATCH",
          data={"children": [{"object": "block", "type": "paragraph",
                              "paragraph": {"rich_text": [{"type": "text", "text": {"content": line[:1900]}}]}}]})


def overview():
    errors, robusca, prs = [], None, []
    try:
        robusca = _cached("robusca", CACHE_NOTION, _robusca)
    except (RuntimeError, urllib.error.URLError, ValueError, KeyError) as e:
        errors.append(f"Agent Central (Notion): {e}")
    try:
        prs = _cached("prs", CACHE_GITHUB, _prs)
    except (urllib.error.URLError, ValueError, KeyError) as e:
        errors.append(f"GitHub: {e}")
    if robusca:
        ans = _answers()
        robusca = {**robusca, "decisions": [{**d, **ans.get(d["id"], {})} for d in robusca["decisions"]]}
    return {"robusca": robusca, "prs": prs, "errors": errors, "generated": time.time()}


def robusca_agent():
    """Robusca as an agent record for her room: status from how recent her last filing is."""
    try:
        r = _cached("robusca", CACHE_NOTION, _robusca)
    except Exception:  # noqa: BLE001 — a broken source must never break the rooms page
        r = None
    status, title = "unknown", "Agent Central not connected"
    if r:
        title = r["heading"]
        open_n = sum(1 for d in r["decisions"] if d["id"] not in _answers())
        if open_n:
            title += f" · {open_n} decision(s) waiting for you"
        if r.get("date"):
            age_h = (time.time() - time.mktime(time.strptime(r["date"], "%Y-%m-%d"))) / 3600
            status = "done" if age_h <= FRESH_HOURS + 24 else "idle"
    return {"name": "Robusca", "tool": "agent-central", "status": status, "last_status": status,
            "workspace": "agent-central", "session": "Notion", "computer": None, "online": status != "unknown",
            "title": title, "since": None}


# ------------------------------------------------------------------ routes ----

def register(mcp, viewer_ok):
    @mcp.custom_route("/agent-central", methods=["GET"])
    async def agent_central(request: Request):
        if not viewer_ok(request):
            return JSONResponse({"error": "view key required"}, status_code=401)
        return JSONResponse(overview(), headers=NO_STORE)

    @mcp.custom_route("/agent-central/decide", methods=["POST"])
    async def decide(request: Request):
        ok, err = secrets_vault._admin_ok(request)  # founder only: admin key, transport rule, lockout
        if not ok:
            return err
        try:
            b = await request.json()
        except ValueError:
            return JSONResponse({"error": "send JSON"}, status_code=400)
        did, answer, note = str(b.get("id", "")), str(b.get("answer", "")).lower(), str(b.get("note", "")).strip()[:300]
        if answer not in ANSWERS:
            return JSONResponse({"error": "answer must be yes, no or later"}, status_code=400)
        ov = overview()
        match = next((d for d in ((ov["robusca"] or {}).get("decisions") or []) if d["id"] == did), None)
        if not match:
            return JSONResponse({"error": "decision not found in the latest filing (it may have moved on)"}, status_code=404)
        prev = _answers().get(did)
        if prev and prev["answer"] == answer and prev["note"] == note and prev["written"]:
            return JSONResponse({"ok": True, "id": did, "answer": answer, "written": True, "repeat": True}, headers=NO_STORE)
        error = None
        try:
            _write_back(match["text"], answer, note)
        except (RuntimeError, urllib.error.URLError, ValueError) as e:
            error = str(e)[:300]
        with _lock:
            _store().execute("INSERT OR REPLACE INTO decisions (id, text, answer, note, at, written, error) VALUES (?,?,?,?,?,?,?)",
                             (did, match["text"], answer, note, time.time(), 0 if error else 1, error))
            _store().commit()
        return JSONResponse({"ok": True, "id": did, "answer": answer, "written": not error, "error": error}, headers=NO_STORE)

    @mcp.tool
    def agent_central_status() -> dict:
        """Robusca's latest Agent Central filing (done, pending, owner decisions with the founder's
        answers) and open pull requests. Read-only: agents cannot answer decisions."""
        return overview()
