from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from model_metrics_support import load_module, write_jsonl


def token_count(timestamp: str, input_tokens: int, cached: int, output: int) -> dict:
    total = {
        "input_tokens": input_tokens,
        "cached_input_tokens": cached,
        "cache_write_input_tokens": 0,
        "output_tokens": output,
        "total_tokens": input_tokens + output,
    }
    payload = {"type": "token_count", "info": {"total_token_usage": total}}
    return {"timestamp": timestamp, "type": "event_msg", "payload": payload}


def turn_context(sid: str) -> dict:
    cwd = f"/home/harness/.local/state/tracker/managed/{sid}/worktree"
    return {
        "timestamp": "2026-12-05T08:00:00Z",
        "type": "turn_context",
        "payload": {"cwd": cwd, "model": "gpt-6.1-terra"},
    }


class CodexUsageTest(unittest.TestCase):
    def test_cached_tokens_are_subtracted_and_counter_resets_are_summed(self) -> None:
        sid = "b" * 64
        lines = [
            turn_context(sid),
            token_count("2026-12-05T08:00:10Z", 10000, 6000, 500),
            token_count("2026-12-05T08:00:20Z", 2000, 1000, 100),
        ]
        with tempfile.TemporaryDirectory() as tmp:
            day_dir = Path(tmp) / "2026" / "12" / "05"
            day_dir.mkdir(parents=True)
            write_jsonl(day_dir / "rollout.jsonl", lines)
            totals = load_module().load_codex_usage(Path(tmp))[sid]
        self.assertEqual(totals.input_tokens, 5000)
        self.assertEqual(totals.cache_read_tokens, 7000)
        self.assertEqual(totals.output_tokens, 600)


if __name__ == "__main__":
    unittest.main()
