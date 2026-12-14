from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from model_metrics_support import claude_line, load_module, write_jsonl

MANAGED = "-home-harness-.local-state-tracker-managed-{sid}-worktree"
ATTEMPT = "-Users-x--local-state-harness-tracker-native-attempts-{sid}-worktree"


def usage(input_tokens: int, cache_write: int, cache_read: int, output: int) -> dict:
    return {
        "input_tokens": input_tokens,
        "cache_creation_input_tokens": cache_write,
        "cache_read_input_tokens": cache_read,
        "output_tokens": output,
    }


class ClaudeUsageTest(unittest.TestCase):
    def test_dedupes_by_message_id_keeping_the_last_usage(self) -> None:
        sid = "a" * 64
        lines = [
            claude_line("msg_1", "2026-12-05T10:00:01Z", usage(100, 1000, 500, 20)),
            claude_line("msg_1", "2026-12-05T10:00:05Z", usage(100, 1000, 500, 250)),
            claude_line("msg_2", "2026-12-05T10:00:10Z", usage(50, 0, 1500, 150)),
        ]
        with tempfile.TemporaryDirectory() as tmp:
            project = Path(tmp) / MANAGED.format(sid=sid)
            project.mkdir()
            write_jsonl(project / "session.jsonl", lines)
            totals = load_module().load_claude_usage(Path(tmp))[sid]
        self.assertEqual(totals.input_tokens, 150)
        self.assertEqual(totals.cache_read_tokens, 2000)
        self.assertEqual(totals.cache_write_tokens, 1000)
        self.assertEqual(totals.output_tokens, 400)

    def test_primary_mac_attempt_layout_joins_claude(self) -> None:
        sid = "c3d0e3f0793ebb6360a9ae2cdd8be225d63a19463e33ffd48f7327a837cb6ca8"
        module = load_module()
        worktree = f"/Users/x/.local/state/harness/tracker-native/attempts/{sid}/worktree"
        self.assertEqual(module.extract_session_id(worktree), sid)
        line = claude_line("msg_a", "2026-12-06T10:00:01Z", {"input_tokens": 7, "output_tokens": 70})
        with tempfile.TemporaryDirectory() as tmp:
            project = Path(tmp) / ATTEMPT.format(sid=sid)
            project.mkdir()
            write_jsonl(project / "s.jsonl", [line])
            self.assertEqual(module.load_claude_usage(Path(tmp))[sid].output_tokens, 70)


if __name__ == "__main__":
    unittest.main()
