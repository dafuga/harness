from __future__ import annotations

import unittest

from model_metrics_support import START_MS, load_module, make_run


def aggregate(mod, runs: list[dict], usage: dict) -> dict:
    return mod.aggregate_metrics(runs, usage, days=0, node_filter=None)


class ReportTest(unittest.TestCase):
    def test_runs_without_usage_are_counted_instead_of_dropped(self) -> None:
        mod = load_module()
        runs = [
            make_run(),
            make_run(id=2, session_id="f" * 64, model="gemini-4-neon", effort="medium", cli="gemini"),
        ]
        report = aggregate(mod, runs, {"e" * 64: mod.UsageTotals(input_tokens=10, output_tokens=600)})
        self.assertEqual(report["coverage"]["runs"], 2)
        self.assertEqual(report["coverage"]["with_usage"], 1)
        self.assertEqual(report["coverage"]["missing_usage"], {"gemini-4-neon:medium": 1})
        markdown = mod.render_markdown(report)
        self.assertIn("Coverage: 1 of 2 runs have token data", markdown)
        self.assertIn("gemini-4-neon:medium (1)", markdown)
        self.assertIn("claude-sonnet-5-5:xhigh (plan)", markdown)

    def test_in_flight_runs_are_counted_but_not_averaged(self) -> None:
        mod = load_module()
        running = make_run(id=2, session_id="2" * 64, state="running", outcome=None, ended_at=None)
        usage = {
            "e" * 64: mod.UsageTotals(input_tokens=10, output_tokens=600),
            "2" * 64: mod.UsageTotals(input_tokens=10, output_tokens=60),
        }
        report = aggregate(mod, [make_run(), running], usage)
        self.assertEqual(report["daily"][0]["tasks"], 1)
        self.assertEqual(report["daily"][0]["avg_output_tokens"], 600)
        self.assertEqual(report["coverage"]["in_flight"], 1)
        self.assertIn("1 still running", mod.render_markdown(report))

    def test_cost_uses_the_rate_card(self) -> None:
        mod = load_module()
        usage = mod.UsageTotals(input_tokens=1_000_000, cache_read_tokens=1_000_000, output_tokens=100_000)
        cost = mod.compute_cost_usd("claude-sonnet-5-5", usage)
        self.assertAlmostEqual(cost, 2.0 + 0.10 + 1.0, places=6)

    def test_daily_row_and_markdown_tables(self) -> None:
        mod = load_module()
        run = make_run(
            session_id="d" * 64,
            model="gemini-4-hydrogen",
            effort="high",
            session_name="Harness: Wayfinder map: backlog",
            ended_at=START_MS + 20_000,
            node="dcnuc3",
        )
        totals = mod.UsageTotals(input_tokens=2000, cache_read_tokens=1000, output_tokens=400)
        report = aggregate(mod, [run], {"d" * 64: totals})
        self.assertEqual(len(report["daily"]), 1)
        row = report["daily"][0]
        self.assertEqual((row["model"], row["effort"], row["kind"]), ("gemini-4-hydrogen", "high", "wayfinder"))
        self.assertEqual(row["tasks"], 1)
        self.assertAlmostEqual(row["output_tokens_per_s"], 20.0, places=3)
        self.assertAlmostEqual(row["first_pass_rate"], 100.0, places=3)
        self.assertAlmostEqual(row["bounce_rate"], 0.0, places=3)
        markdown = mod.render_markdown(report)
        self.assertIn("### Daily Model Metrics", markdown)
        self.assertIn("### Running Totals by Model:Effort & Kind", markdown)
        self.assertIn("gemini-4-hydrogen:high (plan) | wayfinder | 1 |", markdown)


if __name__ == "__main__":
    unittest.main()
