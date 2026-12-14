"""Shared loaders and fixture builders for the model metrics regression tests."""

from __future__ import annotations

import importlib.util
import json
import sys
from importlib.machinery import SourceFileLoader
from pathlib import Path
from types import ModuleType

SCRIPT = Path(__file__).resolve().parents[1] / "scripts/model-metrics"
START_MS = 1796472000000  # 2026-12-05T12:00:00Z


def load_module() -> ModuleType:
    loader = SourceFileLoader("model_metrics", str(SCRIPT))
    spec = importlib.util.spec_from_loader("model_metrics", loader)
    assert spec is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules["model_metrics"] = module
    loader.exec_module(module)
    return module


def write_jsonl(path: Path, rows: list[dict]) -> None:
    path.write_text("".join(json.dumps(row) + "\n" for row in rows), encoding="utf-8")


def claude_line(msg_id: str, timestamp: str, usage: dict) -> dict:
    message = {"id": msg_id, "model": "claude-sonnet-5-5", "usage": usage}
    return {"timestamp": timestamp, "message": message}


def make_run(**overrides: object) -> dict:
    base = {
        "id": 1,
        "session_id": "e" * 64,
        "model": "claude-sonnet-5-5",
        "effort": "xhigh",
        "attempt": 1,
        "outcome": "done",
        "state": "finished",
        "session_name": "Harness: feature",
        "started_at": START_MS,
        "ended_at": START_MS + 60_000,
        "node": "a",
        "cli": "claude",
    }
    return {**base, **overrides}
