from __future__ import annotations

import sqlite3
import tempfile
import unittest
from pathlib import Path

from model_metrics_support import load_module, write_jsonl

SCHEMA = (
    "CREATE TABLE conversation_summaries "
    "(conversation_id TEXT PRIMARY KEY, parent_conversation_id TEXT NOT NULL DEFAULT '')"
)


def write_conversation_db(root: Path) -> None:
    con = sqlite3.connect(root / "conversation_summaries.db")
    con.execute(SCHEMA)
    con.execute("INSERT INTO conversation_summaries VALUES ('conv-child', 'conv-parent')")
    con.commit()
    con.close()


def log_dir(root: Path, conversation: str) -> Path:
    path = root / "brain" / conversation / ".system_generated" / "logs"
    path.mkdir(parents=True)
    return path


def model_event(created_at: str, input_tokens: int, cache_read: int, output: int) -> dict:
    return {
        "source": "MODEL",
        "created_at": created_at,
        "model": "gemini-4-hydrogen-medium",
        "input_tokens": input_tokens,
        "cache_read_tokens": cache_read,
        "output_tokens": output,
    }


class AntigravityUsageTest(unittest.TestCase):
    def test_transcript_usage_rolls_child_conversations_up_to_the_parent(self) -> None:
        sid = "c" * 64
        brief = f"Read /home/harness/.local/state/tracker/managed/{sid}/brief.md"
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            write_conversation_db(root)
            parent = [
                {"type": "USER_INPUT", "content": brief},
                model_event("2026-12-05T12:00:05Z", 10000, 4000, 500),
            ]
            write_jsonl(log_dir(root, "conv-parent") / "transcript.jsonl", parent)
            child = [model_event("2026-12-05T12:00:10Z", 3000, 1000, 200)]
            write_jsonl(log_dir(root, "conv-child") / "transcript.jsonl", child)
            totals = load_module().load_antigravity_usage(root)[sid]
        self.assertEqual(totals.input_tokens, 8000)
        self.assertEqual(totals.cache_read_tokens, 5000)
        self.assertEqual(totals.output_tokens, 700)


if __name__ == "__main__":
    unittest.main()
