"""Offline regression for the host quota helper."""

import contextlib
import io
from pathlib import Path
from types import SimpleNamespace
import runpy
import unittest
from unittest.mock import patch
from urllib.error import HTTPError


class ClaudeUsageTest(unittest.TestCase):
    def test_expired_first_match_does_not_mask_current_account(self):
        path = Path(__file__).resolve().parents[1] / "scripts/claude-usage"
        main = runpy.run_path(str(path))["main"]
        oauth = {
            None: {"accessToken": "fixture-expired", "expiresAt": 1000},
            "local-account": {"accessToken": "fixture-current", "expiresAt": 4000},
        }
        quota = {
            "five_hour": {"utilization": 12, "resets_at": "2026-11-29T17:00:00+00:00"},
            "seven_day": {"utilization": 95.5, "resets_at": "2026-12-01T00:00:00+00:00"},
        }

        def provider(token):
            if token != "fixture-current":
                raise HTTPError("https://example.invalid", 401, "Invalid bearer token", {}, None)
            return quota

        stdout, stderr = io.StringIO(), io.StringIO()
        with (
            patch.dict(main.__globals__, {
                "read_oauth": lambda account=None: oauth[account],
                "read_quota": provider,
            }),
            patch("pwd.getpwuid", return_value=SimpleNamespace(pw_name="local-account")),
            patch("time.time", return_value=2),
            contextlib.redirect_stdout(stdout),
            contextlib.redirect_stderr(stderr),
        ):
            self.assertEqual(main(), 0, stderr.getvalue())
        self.assertEqual(
            stdout.getvalue(),
            "seven_day 95.5 2026-12-01T00:00:00+00:00\n"
            "five_hour 12 2026-11-29T17:00:00+00:00\n",
        )
        self.assertEqual(stderr.getvalue(), "")


if __name__ == "__main__":
    unittest.main()
