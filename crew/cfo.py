"""CFO: every model call in the crew goes through here.

Caps live in code, not in a prompt: max tasks per run, max retries per step,
max dollars per run. Each attempt is appended to ledger.csv. Past a cap,
BudgetExceeded is raised and the run dies.

Cost is an estimate from characters in and out times the seat's
usd_per_1k_chars in crew.json. Set those rates to your providers' prices.
"""
from __future__ import annotations

import csv
import datetime as dt
import subprocess
import threading
from pathlib import Path


class BudgetExceeded(RuntimeError):
    pass


class SeatFailed(RuntimeError):
    pass


class CFO:
    def __init__(self, budget: dict, seats: dict, ledger: Path, run_id: str, cwd: Path | None = None):
        self.max_tasks = int(budget.get("max_tasks", 16))
        self.max_retries = int(budget.get("max_retries", 2))
        self.max_usd = float(budget.get("max_usd", 2.0))
        self.timeout = int(budget.get("timeout_seconds", 600))
        self.seats = seats
        self.ledger = ledger
        self.run_id = run_id
        self.cwd = cwd
        self.tasks = 0
        self.spent = 0.0
        self._lock = threading.Lock()

    def _record(self, seat: str, step: str, attempt: int, chars_in: int, chars_out: int, usd: float, ok: bool):
        new = not self.ledger.exists()
        with self._lock, self.ledger.open("a", newline="", encoding="utf-8") as fh:
            w = csv.writer(fh)
            if new:
                w.writerow(["time", "run", "seat", "step", "attempt", "chars_in", "chars_out", "usd", "ok", "run_total_usd"])
            w.writerow([dt.datetime.now().isoformat(timespec="seconds"), self.run_id, seat, step, attempt,
                        chars_in, chars_out, f"{usd:.5f}", ok, f"{self.spent:.5f}"])

    def _reserve(self, seat: str, step: str):
        with self._lock:
            if self.tasks >= self.max_tasks:
                raise BudgetExceeded(f"task cap hit ({self.max_tasks}) before {seat}:{step}")
            if self.spent >= self.max_usd:
                raise BudgetExceeded(f"money cap hit (${self.spent:.4f} of ${self.max_usd}) before {seat}:{step}")
            self.tasks += 1

    def call(self, seat: str, step: str, prompt: str) -> str:
        """Runs one seat on a prompt, with up to max_retries retries. Returns stdout."""
        spec = self.seats[seat]
        rate = float(spec.get("usd_per_1k_chars", 0.0))
        stdin = bool(spec.get("stdin", False))
        last_err = ""
        for attempt in range(1, self.max_retries + 2):
            self._reserve(seat, step)
            cmd = list(spec["cmd"]) if stdin else [p.replace("{prompt}", prompt) for p in spec["cmd"]]
            ok = False
            out = ""
            try:
                proc = subprocess.run(cmd, input=prompt if stdin else None,
                                      stdin=None if stdin else subprocess.DEVNULL, capture_output=True, text=True,
                                      timeout=self.timeout, cwd=str(self.cwd) if self.cwd else None)
                out = proc.stdout.strip()
                ok = proc.returncode == 0 and bool(out)
                last_err = (proc.stderr.strip() or out)[-500:] or f"exit {proc.returncode}, empty output"
            except subprocess.TimeoutExpired:
                last_err = f"timed out after {self.timeout}s"
            except FileNotFoundError:
                last_err = f"{cmd[0]} is not installed"
                usd = 0.0
                self._record(seat, step, attempt, len(prompt), 0, usd, False)
                raise SeatFailed(f"{seat}: {last_err}")
            usd = (len(prompt) + len(out)) / 1000.0 * rate
            with self._lock:
                self.spent += usd
            self._record(seat, step, attempt, len(prompt), len(out), usd, ok)
            if ok:
                if self.spent > self.max_usd:
                    raise BudgetExceeded(f"money cap passed (${self.spent:.4f} of ${self.max_usd}) at {seat}:{step}")
                return out
        raise SeatFailed(f"{seat}:{step} failed after {self.max_retries + 1} attempts: {last_err}")
