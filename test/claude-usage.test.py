"""Offline regression for the host quota helper."""

import contextlib
import io
from pathlib import Path
from types import SimpleNamespace
import runpy
import tempfile
import unittest
from unittest.mock import Mock, patch
from urllib.error import HTTPError


NOW = 1795978800  # 2026-11-29T19:00:00Z
QUOTA = {
    "five_hour": {"utilization": 12, "resets_at": "2026-11-29T20:00:00+00:00"},
    "seven_day": {"utilization": 95.5, "resets_at": "2026-12-01T00:00:00+00:00"},
}
EXPECTED = (
    "seven_day 95.5 2026-12-01T00:00:00+00:00\n"
    "five_hour 12 2026-11-29T20:00:00+00:00\n"
)


def invoke(home, provider, now):
    path = Path(__file__).resolve().parents[1] / "scripts/claude-usage"
    main = runpy.run_path(str(path))["main"]
    oauth = {
        None: {"accessToken": "fixture-expired", "expiresAt": (NOW - 1) * 1000},
        "local-account": {"accessToken": "fixture-current", "expiresAt": (NOW + 86400) * 1000},
    }
    stdout, stderr = io.StringIO(), io.StringIO()
    with (
        patch.dict(main.__globals__, {
            "read_oauth": lambda account=None: oauth[account],
            "read_quota": provider,
        }),
        patch("pathlib.Path.home", return_value=home),
        patch("pwd.getpwuid", return_value=SimpleNamespace(pw_name="local-account")),
        patch("time.time", return_value=now),
        contextlib.redirect_stdout(stdout),
        contextlib.redirect_stderr(stderr),
    ):
        result = main()
    return result, stdout.getvalue(), stderr.getvalue()


class ClaudeUsageTest(unittest.TestCase):
    def test_current_account_reading_survives_rate_limit(self):
        rate_limit = HTTPError("https://example.invalid", 429, "Too Many Requests", {
            "Retry-After": "90",
        }, None)
        updated_quota = {**QUOTA, "seven_day": {**QUOTA["seven_day"], "utilization": 97}}
        provider = Mock(side_effect=[QUOTA, rate_limit, updated_quota])
        with tempfile.TemporaryDirectory() as directory:
            home = Path(directory)
            self.assertEqual(invoke(home, provider, NOW), (0, EXPECTED, ""))
            status, lines, warning = invoke(home, provider, NOW + 1)
            self.assertEqual((status, lines), (0, EXPECTED))
            self.assertIn("cached quota", warning)
            self.assertEqual(invoke(home, provider, NOW + 90)[:2], (0, EXPECTED))
            self.assertEqual(provider.call_count, 2)
            self.assertEqual(
                invoke(home, provider, NOW + 91), (0, EXPECTED.replace("95.5", "97"), "")
            )
        self.assertEqual([call.args for call in provider.call_args_list], [("fixture-current",)] * 3)

    def test_rate_limit_without_a_current_sample_still_backs_off(self):
        rate_limit = HTTPError("https://example.invalid", 429, "Too Many Requests", {}, None)
        provider = Mock(side_effect=[rate_limit, QUOTA])
        with tempfile.TemporaryDirectory() as directory:
            home = Path(directory)
            self.assertEqual(invoke(home, provider, NOW)[:2], (1, ""))
            self.assertEqual(invoke(home, provider, NOW + 1)[:2], (1, ""))
            self.assertEqual(provider.call_count, 1)
            self.assertEqual(invoke(home, provider, NOW + 300), (0, EXPECTED, ""))

    def test_cached_reading_expires_at_reset_and_never_hides_an_auth_failure(self):
        unauthorized = HTTPError("https://example.invalid", 401, "Invalid bearer token", {}, None)
        rate_limit = HTTPError("https://example.invalid", 429, "Too Many Requests", {
            "Retry-After": "Sun, 29 Nov 2026 21:00:00 GMT",
        }, None)
        provider = Mock(side_effect=[QUOTA, rate_limit, unauthorized, rate_limit])
        with tempfile.TemporaryDirectory() as directory:
            home = Path(directory)
            self.assertEqual(invoke(home, provider, NOW), (0, EXPECTED, ""))
            self.assertEqual(invoke(home, provider, NOW + 1)[:2], (0, EXPECTED))
            self.assertEqual(invoke(home, provider, NOW + 3600)[:2], (1, ""))
            self.assertEqual(provider.call_count, 2)
            self.assertEqual(invoke(home, provider, NOW + 7200)[:2], (1, ""))
            self.assertEqual(invoke(home, provider, NOW + 7201)[:2], (1, ""))
            self.assertEqual(provider.call_count, 4)


if __name__ == "__main__":
    unittest.main()
