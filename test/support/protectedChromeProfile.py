"""Synthetic, offline lifecycle fixture. Expose the real phone socket with a disposable store."""
from pathlib import Path
from runpy import run_path
import sys

profile = run_path(sys.argv[1])
store = Path(sys.argv[2])
work = Path(sys.argv[3])
clock = profile["now"]
profile["session"].__globals__["now"] = lambda: clock() + (90000 if (work / "expire").exists() else 0)
profile['session'](store, work, 'harness-browser-fixture')
