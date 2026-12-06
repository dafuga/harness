from __future__ import annotations

from importlib.machinery import SourceFileLoader
import contextlib
import importlib.util
import io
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

    def test_primary_mac_attempt_layout_joins_claude(self) -> None:
        mod = load_module()
        sid = "c3d0e3f0793ebb6360a9ae2cdd8be225d63a19463e33ffd48f7327a837cb6ca8"
        self.assertEqual(
            mod.extract_session_id(f"/Users/x/.local/state/harness/tracker-native/attempts/{sid}/worktree"),
            sid,
        )
        with tempfile.TemporaryDirectory() as tmp:
            proj = Path(tmp) / f"-Users-x--local-state-harness-tracker-native-attempts-{sid}-worktree"
            proj.mkdir()
            line = {
                "timestamp": "2026-12-06T10:00:01Z",
                "message": {
                    "id": "msg_a",
                    "model": "claude-sonnet-5-5",
                    "usage": {"input_tokens": 7, "output_tokens": 70},
                },
            }
            (proj / "s.jsonl").write_text(json.dumps(line) + "\n", encoding="utf-8")
            usage = mod.load_claude_usage(Path(tmp))
            self.assertEqual(usage[sid].output_tokens, 70)

    def test_report_counts_runs_without_usage_instead_of_dropping_them(self) -> None:
        mod = load_module()
        runs = [
            {"id": 1, "session_id": "e" * 64, "model": "claude-sonnet-5-5", "effort": "xhigh",
             "outcome": "done", "session_name": "Harness: feature", "started_at": 1796472000000,
             "ended_at": 1796472060000, "node": "a", "cli": "claude"},
            {"id": 2, "session_id": "f" * 64, "model": "gemini-4-neon", "effort": "medium",
             "outcome": "done", "session_name": "Harness: feature", "started_at": 1796472000000,
             "ended_at": 1796472060000, "node": "b", "cli": "gemini"},
        ]
        usage = {"e" * 64: mod.UsageTotals(input_tokens=10, output_tokens=600)}
        report = mod.aggregate_metrics(runs, usage, days=0, node_filter=None)
        self.assertEqual(report["coverage"]["runs"], 2)
        self.assertEqual(report["coverage"]["with_usage"], 1)
        self.assertEqual(report["coverage"]["missing_usage"], {"gemini-4-neon:medium": 1})
        md = mod.render_markdown(report)
        self.assertIn("Coverage: 1 of 2 runs have token data", md)
        self.assertIn("gemini-4-neon:medium (1)", md)
        self.assertIn("claude-sonnet-5-5:xhigh (plan)", md)

    def test_in_flight_runs_are_counted_but_not_averaged(self) -> None:
        mod = load_module()
        base = {"model": "claude-sonnet-5-5", "effort": "xhigh", "session_name": "Harness: feature",
                "started_at": 1796472000000, "node": "a", "cli": "claude"}
        runs = [
            {**base, "id": 1, "session_id": "1" * 64, "state": "finished", "outcome": "done",
             "ended_at": 1796472060000},
            {**base, "id": 2, "session_id": "2" * 64, "state": "running", "outcome": None, "ended_at": None},
        ]
        usage = {
            "1" * 64: mod.UsageTotals(input_tokens=10, output_tokens=600),
            "2" * 64: mod.UsageTotals(input_tokens=10, output_tokens=60),
        }
        report = mod.aggregate_metrics(runs, usage, days=0, node_filter=None)
        self.assertEqual(report["daily"][0]["tasks"], 1)
        self.assertEqual(report["daily"][0]["avg_output_tokens"], 600)
        self.assertEqual(report["coverage"]["in_flight"], 1)
        self.assertIn("1 still running", mod.render_markdown(report))

    def test_main_reads_a_runs_file_and_prints_markdown_and_json(self) -> None:
        mod = load_module()
        sid = "9" * 64
        run = {"id": 5, "session_id": sid, "model": "claude-opus-5-5", "effort": "high", "attempt": 1,
               "outcome": "done", "state": "finished", "session_name": "Harness: feature",
               "started_at": 1796472000000, "ended_at": 1796472100000, "node": "n", "cli": "claude",
               "input_tokens": 100, "cache_read_tokens": 1_000_000, "cache_write_tokens": 0,
               "output_tokens": 5000}
        with tempfile.TemporaryDirectory() as tmp:
            runs_file = Path(tmp) / "runs.json"
            runs_file.write_text(json.dumps([run]), encoding="utf-8")
            argv = ["--runs-file", str(runs_file), "--days", "0", "--claude-dir", f"{tmp}/none",
                    "--codex-dir", f"{tmp}/none", "--antigravity-dir", f"{tmp}/none"]
            out = io.StringIO()
            with contextlib.redirect_stdout(out):
                self.assertEqual(mod.main(argv), 0)
            self.assertIn("claude-opus-5-5:high (plan) | code | 1 |", out.getvalue())
            self.assertIn("$0.300", out.getvalue())  # 0.0004 input + 0.20 cache read + 0.10 output
            out = io.StringIO()
            with contextlib.redirect_stdout(out):
                self.assertEqual(mod.main([*argv, "--format", "json"]), 0)
            self.assertEqual(json.loads(out.getvalue())["coverage"]["with_usage"], 1)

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
