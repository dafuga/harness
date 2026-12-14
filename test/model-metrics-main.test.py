from __future__ import annotations

import contextlib
import io
import json
import tempfile
import unittest
from pathlib import Path

from model_metrics_support import load_module, make_run


def run_main(mod, argv: list[str]) -> str:
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        status = mod.main(argv)
    assert status == 0
    return out.getvalue()


class MainTest(unittest.TestCase):
    def test_runs_file_prints_markdown_and_json(self) -> None:
        run = make_run(
            id=5,
            session_id="9" * 64,
            model="claude-opus-5-5",
            effort="high",
            ended_at=1796472100000,
            node="n",
            input_tokens=100,
            cache_read_tokens=1_000_000,
            cache_write_tokens=0,
            output_tokens=5000,
        )
        with tempfile.TemporaryDirectory() as tmp:
            runs_file = Path(tmp) / "runs.json"
            runs_file.write_text(json.dumps([run]), encoding="utf-8")
            none = f"{tmp}/none"
            argv = ["--runs-file", str(runs_file), "--days", "0", "--claude-dir", none]
            argv += ["--codex-dir", none, "--antigravity-dir", none]
            mod = load_module()
            markdown = run_main(mod, argv)
            report = json.loads(run_main(mod, [*argv, "--format", "json"]))
        self.assertIn("claude-opus-5-5:high (plan) | code | 1 |", markdown)
        self.assertIn("$0.300", markdown)  # 0.0004 input + 0.20 cache read + 0.10 output
        self.assertEqual(report["coverage"]["with_usage"], 1)


if __name__ == "__main__":
    unittest.main()
