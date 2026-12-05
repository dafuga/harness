from __future__ import annotations

from importlib.machinery import SourceFileLoader
import importlib.util
import json
from pathlib import Path
import sqlite3
import sys
import tempfile
import unittest


def load_module():
    path = Path(__file__).resolve().parents[1] / "scripts/model-metrics"
    loader = SourceFileLoader("model_metrics", str(path))
    spec = importlib.util.spec_from_loader("model_metrics", loader)
    assert spec is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules["model_metrics"] = module
    loader.exec_module(module)
    return module


class ModelMetricsTest(unittest.TestCase):
    def test_claude_dedupes_by_message_id(self) -> None:
        mod = load_module()
        sid = "a" * 64
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            proj = root / f"-home-harness-.local-state-tracker-managed-{sid}-worktree"
            proj.mkdir()
            jsonl = proj / "session.jsonl"
            lines = [
                {
                    "timestamp": "2026-12-05T10:00:01Z",
                    "message": {
                        "id": "msg_1",
                        "model": "claude-sonnet-5-5",
                        "usage": {
                            "input_tokens": 100,
                            "cache_creation_input_tokens": 1000,
                            "cache_read_input_tokens": 500,
                            "output_tokens": 20,
                        },
                    },
                },
                {
                    "timestamp": "2026-12-05T10:00:05Z",
                    "message": {
                        "id": "msg_1",
                        "model": "claude-sonnet-5-5",
                        "usage": {
                            "input_tokens": 100,
                            "cache_creation_input_tokens": 1000,
                            "cache_read_input_tokens": 500,
                            "output_tokens": 250,
                        },
                    },
                },
                {
                    "timestamp": "2026-12-05T10:00:10Z",
                    "message": {
                        "id": "msg_2",
                        "model": "claude-sonnet-5-5",
                        "usage": {
                            "input_tokens": 50,
                            "cache_creation_input_tokens": 0,
                            "cache_read_input_tokens": 1500,
                            "output_tokens": 150,
                        },
                    },
                },
            ]
            jsonl.write_text("\n".join(json.dumps(line) for line in lines) + "\n", encoding="utf-8")

            usage = mod.load_claude_usage(root)
            self.assertIn(sid, usage)
            self.assertEqual(usage[sid].input_tokens, 150)
            self.assertEqual(usage[sid].cache_read_tokens, 2000)
            self.assertEqual(usage[sid].cache_write_tokens, 1000)
            self.assertEqual(usage[sid].output_tokens, 400)

    def test_codex_handles_cached_subtraction_and_resets(self) -> None:
        mod = load_module()
        sid = "b" * 64
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            day_dir = root / "2026" / "12" / "05"
            day_dir.mkdir(parents=True)
            jsonl = day_dir / "rollout.jsonl"
            lines = [
                {
                    "timestamp": "2026-12-05T08:00:00Z",
                    "type": "turn_context",
                    "payload": {
                        "cwd": f"/home/harness/.local/state/tracker/managed/{sid}/worktree",
                        "model": "gpt-6.1-terra",
                    },
                },
                {
                    "timestamp": "2026-12-05T08:00:10Z",
                    "type": "event_msg",
                    "payload": {
                        "type": "token_count",
                        "info": {
                            "total_token_usage": {
                                "input_tokens": 10000,
                                "cached_input_tokens": 6000,
                                "cache_write_input_tokens": 0,
                                "output_tokens": 500,
                                "total_tokens": 10500,
                            }
                        },
                    },
                },
                {
                    "timestamp": "2026-12-05T08:00:20Z",
                    "type": "event_msg",
                    "payload": {
                        "type": "token_count",
                        "info": {
                            "total_token_usage": {
                                "input_tokens": 2000,
                                "cached_input_tokens": 1000,
                                "cache_write_input_tokens": 0,
                                "output_tokens": 100,
                                "total_tokens": 2100,
                            }
                        },
                    },
                },
            ]
            jsonl.write_text("\n".join(json.dumps(line) for line in lines) + "\n", encoding="utf-8")

            usage = mod.load_codex_usage(root)
            self.assertIn(sid, usage)
            self.assertEqual(usage[sid].input_tokens, 5000)
            self.assertEqual(usage[sid].cache_read_tokens, 7000)
            self.assertEqual(usage[sid].output_tokens, 600)

    def test_antigravity_transcript_and_child_rollup(self) -> None:
        mod = load_module()
        sid = "c" * 64
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            db = root / "conversation_summaries.db"
            con = sqlite3.connect(db)
            con.execute(
                "CREATE TABLE conversation_summaries (conversation_id TEXT PRIMARY KEY, parent_conversation_id TEXT NOT NULL DEFAULT '')"
            )
            con.execute("INSERT INTO conversation_summaries VALUES ('conv-child', 'conv-parent')")
            con.commit()
            con.close()

            parent_log = root / "brain" / "conv-parent" / ".system_generated" / "logs"
            child_log = root / "brain" / "conv-child" / ".system_generated" / "logs"
            parent_log.mkdir(parents=True)
            child_log.mkdir(parents=True)

            (parent_log / "transcript.jsonl").write_text(
                "\n".join(
                    [
                        json.dumps(
                            {
                                "type": "USER_INPUT",
                                "content": f"Read /home/harness/.local/state/tracker/managed/{sid}/brief.md",
                            }
                        ),
                        json.dumps(
                            {
                                "source": "MODEL",
                                "created_at": "2026-12-05T12:00:05Z",
                                "model": "gemini-4-hydrogen-medium",
                                "input_tokens": 10000,
                                "cache_read_tokens": 4000,
                                "output_tokens": 500,
                            }
                        ),
                    ]
                )
                + "\n",
                encoding="utf-8",
            )
            (child_log / "transcript.jsonl").write_text(
                json.dumps(
                    {
                        "source": "MODEL",
                        "created_at": "2026-12-05T12:00:10Z",
                        "model": "gemini-4-hydrogen-medium",
                        "input_tokens": 3000,
                        "cache_read_tokens": 1000,
                        "output_tokens": 200,
                    }
                )
                + "\n",
                encoding="utf-8",
            )

            usage = mod.load_antigravity_usage(root)
            self.assertIn(sid, usage)
            self.assertEqual(usage[sid].input_tokens, 8000)
            self.assertEqual(usage[sid].cache_read_tokens, 5000)
            self.assertEqual(usage[sid].output_tokens, 700)

    def test_cost_and_markdown_aggregation(self) -> None:
        mod = load_module()
        sid = "d" * 64
        usage = mod.UsageTotals(
            input_tokens=1_000_000,
            cache_read_tokens=1_000_000,
            cache_write_tokens=0,
            output_tokens=100_000,
        )
        cost = mod.compute_cost_usd("claude-sonnet-5-5", usage)
        self.assertIsNotNone(cost)
        self.assertAlmostEqual(cost, 2.0 + 0.10 + 1.0, places=6)

        runs = [
            {
                "id": 1,
                "session_id": sid,
                "model": "gemini-4-hydrogen",
                "effort": "high",
                "attempt": 1,
                "outcome": "done",
                "session_name": "Harness: Wayfinder map: backlog",
                "started_at": 1796472000000,  # 2026-12-05T12:00:00Z
                "ended_at": 1796472020000,    # +20s
                "node": "dcnuc3",
            }
        ]
        report = mod.aggregate_metrics(
            runs,
            {
                sid: mod.UsageTotals(
                    input_tokens=2000,
                    cache_read_tokens=1000,
                    cache_write_tokens=0,
                    output_tokens=400,
                )
            },
            days=0,
            node_filter=None,
        )
        self.assertEqual(len(report["daily"]), 1)
        row = report["daily"][0]
        self.assertEqual(row["model"], "gemini-4-hydrogen")
        self.assertEqual(row["effort"], "high")
        self.assertEqual(row["kind"], "wayfinder")
        self.assertEqual(row["tasks"], 1)
        self.assertAlmostEqual(row["output_tokens_per_s"], 20.0, places=3)
        self.assertAlmostEqual(row["first_pass_rate"], 100.0, places=3)
        self.assertAlmostEqual(row["bounce_rate"], 0.0, places=3)
        md = mod.render_markdown(report)
        self.assertIn("### Daily Model Metrics", md)
        self.assertIn("### Running Totals by Model:Effort & Kind", md)
        self.assertIn("gemini-4-hydrogen:high (plan) | wayfinder | 1 |", md)


if __name__ == "__main__":
    unittest.main()
