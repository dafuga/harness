#!/usr/bin/env python3
"""Offline unit tests for scripts/gemini-usage and scripts/cos-tick quota wiring."""

from __future__ import annotations

import importlib.machinery
import importlib.util
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent


def load_script(name: str, rel_path: str):
    path = ROOT / rel_path
    loader = importlib.machinery.SourceFileLoader(name, str(path))
    spec = importlib.util.spec_from_loader(name, loader)
    assert spec is not None
    module = importlib.util.module_from_spec(spec)
    loader.exec_module(module)
    return module


gemini_usage = load_script("gemini_usage", "scripts/gemini-usage")
cos_tick = load_script("cos_tick", "scripts/cos-tick")

SAMPLE_NOW = 1796158973.0  # 2026-12-01T21:02:53Z
SAMPLE_SCREEN = """Antigravity CLI 1.5.21
user@example.invalid (Google AI Ultra)
? for shortcuts
└ Models & Quota
  Account: user@example.invalid
GEMINI MODELS
  Models within this group: Gemini 4 Neon, Gemini 4 Carbon, Gemini 4 Hydrogen, Orchestrator (Neon)
  Weekly Limit Remaining
    [███████████████████████████████░░░░░░░░░░░░░░░░░░░] 61.94%
    Refreshes in 6d 9h 9m
  Five Hour Limit Remaining
    [██████████████████████████░░░░░░░░░░░░░░░░░░░░░░░░] 52.40%
    Refreshes in 9m
CLAUDE AND GPT MODELS
  Models within this group: Claude Opus 5.5, Claude Sonnet 5.5
  Weekly Limit Remaining
    [██████████████████████████████████████████████████] 100.00%
    Quota available
  Five Hour Limit Remaining
    [██████████████████████████████████████████████████] 100.00%
    Quota available
"""

SAMPLE_DESKTOP_CACHE = {
    "at": int(SAMPLE_NOW * 1000),
    "plan": "Google AI Ultra",
    "readAt": "2026-12-01T21:02:53.000Z",
    "limits": [
        {
            "id": "weekly",
            "label": "Weekly · Gemini",
            "left": 62.45,
            "resetsAt": "2026-12-08T06:12:00.000Z",
        },
        {
            "id": "session",
            "label": "5-hour · Gemini",
            "left": 54.43,
            "resetsAt": "2026-12-01T21:12:00.000Z",
        },
    ],
}


class GeminiParseTests(unittest.TestCase):
    def test_parses_plan_windows_models_and_redacts_account(self) -> None:
        reading = gemini_usage.parse_quota_screen(SAMPLE_SCREEN, SAMPLE_NOW)
        assert reading is not None
        self.assertEqual(reading["plan"], "Google AI Ultra")
        self.assertEqual(
            reading["models"],
            ["Gemini 4 Neon", "Gemini 4 Carbon", "Gemini 4 Hydrogen", "Orchestrator (Neon)"],
        )
        self.assertTrue(reading["shared_pool"])
        self.assertEqual(
            reading["seven_day"],
            {"used": 38.06, "left": 61.94, "resets_at": "2026-12-08T06:11:53+00:00"},
        )
        self.assertEqual(
            reading["five_hour"],
            {"used": 47.6, "left": 52.4, "resets_at": "2026-12-01T21:11:53+00:00"},
        )
        self.assertEqual(
            reading["claude_gpt"],
            {
                "seven_day": {"used": 0.0, "left": 100.0, "resets_at": None},
                "five_hour": {"used": 0.0, "left": 100.0, "resets_at": None},
            },
        )
        self.assertNotIn("user@example.invalid", json.dumps(reading))

    def test_compact_text_fits_cos_tick_summary_limit(self) -> None:
        reading = gemini_usage.parse_quota_screen(SAMPLE_SCREEN, SAMPLE_NOW)
        assert reading is not None
        text = gemini_usage.format_text(reading)
        self.assertEqual(
            text,
            "plan Google AI Ultra\nseven_day 38.06% 2026-12-08T06:11Z\nfive_hour 47.6% 2026-12-01T21:11Z",
        )
        self.assertLessEqual(len(text.replace("\n", " | ")), 105)
        self.assertNotIn("user@example.invalid", text)

    def test_rejects_unauthenticated_or_partial_screen(self) -> None:
        self.assertIsNone(
            gemini_usage.parse_quota_screen("select an authentication method", SAMPLE_NOW)
        )
        self.assertIsNone(
            gemini_usage.parse_quota_screen(SAMPLE_SCREEN.replace("%", " credits"), SAMPLE_NOW)
        )


class GeminiCacheAndTickTests(unittest.TestCase):
    def test_cache_reuses_fresh_reading_and_falls_back_on_error(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            cache_path = Path(tmp) / "quota.json"
            missing = Path(tmp) / "gemini-rate-limits.json"
            calls = 0

            def live_reader() -> str:
                nonlocal calls
                calls += 1
                return SAMPLE_SCREEN

            first = gemini_usage.load_quota(
                cache_path, now_ts=SAMPLE_NOW, reader=live_reader, desktop_path=missing
            )
            second = gemini_usage.load_quota(
                cache_path, now_ts=SAMPLE_NOW + 30, reader=live_reader, desktop_path=missing
            )
            self.assertEqual(calls, 1)
            self.assertEqual(first, second)
            fallback = gemini_usage.load_quota(
                cache_path, now_ts=SAMPLE_NOW + 120, reader=lambda: "", desktop_path=missing
            )
            self.assertEqual(fallback, first)

    def test_prefers_fresh_desktop_quota_cache_without_spawning_agy(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            cache_path = Path(tmp) / "quota.json"
            desktop_path = Path(tmp) / "gemini-rate-limits.json"
            desktop_path.write_text(json.dumps(SAMPLE_DESKTOP_CACHE), encoding="utf-8")
            os.chmod(desktop_path, 0o600)
            calls = 0

            def live_reader() -> str:
                nonlocal calls
                calls += 1
                return SAMPLE_SCREEN

            reading = gemini_usage.load_quota(
                cache_path, now_ts=SAMPLE_NOW + 120, reader=live_reader, desktop_path=desktop_path
            )
            assert reading is not None
            self.assertEqual(calls, 0)
            self.assertEqual(reading["source"], "desktop-cache")
            self.assertEqual(
                gemini_usage.format_text(reading),
                "plan Google AI Ultra\nseven_day 37.55% 2026-12-08T06:12Z\nfive_hour 45.57% 2026-12-01T21:12Z",
            )
            os.chmod(desktop_path, 0o644)
            self.assertEqual(gemini_usage.read_desktop_cache(desktop_path), (None, 0.0))

    def test_cos_tick_quota_includes_gemini_usage_and_active_holds(self) -> None:
        auto_status = {
            "enabled": True,
            "active_runs": 1,
            "ready": [],
            "stuck": [],
            "quota_holds": {"codex": None, "claude": None, "gemini": "2026-12-01T21:00:00.000Z"},
        }
        outputs = {
            "claude-usage": (0, "seven_day 90.0 2026-12-02T12:00:00+00:00"),
            "gemini-usage": (
                0,
                "plan Google AI Ultra\nseven_day 38.06% 2026-12-08T06:11Z\nfive_hour 47.6% 2026-12-01T21:11Z",
            ),
        }
        with (
            mock.patch.object(cos_tick, "run_json", return_value=auto_status),
            mock.patch.object(
                cos_tick, "find_usage_helper", side_effect=lambda n: Path(f"/mock/{n}")
            ),
            mock.patch.object(
                cos_tick, "run_cmd", side_effect=lambda cmd, timeout=12: outputs[Path(cmd[0]).name]
            ),
            mock.patch.object(cos_tick, "codex_usage_line", return_value=None),
        ):
            joined = "\n".join(cos_tick.section_quota())
        self.assertIn('quota_holds: {"gemini": "2026-12-01T21:00:00.000Z"}', joined)
        self.assertIn(
            "gemini-usage: plan Google AI Ultra | seven_day 38.06% 2026-12-08T06:11Z | five_hour 47.6% 2026-12-01T21:11Z",
            joined,
        )


if __name__ == "__main__":
    unittest.main()
