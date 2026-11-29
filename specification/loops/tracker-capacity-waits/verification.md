# Capacity-wait verification

The clean red checkpoint `08745f2365a3fb4a4b1520c33dfafa1fd1a6fd88` returned 400 when registering the typed wait. The same test and frozen test corpus passed at `af169d972d6b7acacf4c4c44ff8b1a1e6d9aca4f`.

Five focused tests exercised registration, the read-only queue and signed spoke transport, exact candidate and scope, stale and saturated hosts, simultaneous ticks, existing launch intents, unresolved decisions, manual holds, opt-out and an overdue receipt. A separate late-answer case exercised the manual unblock projection. The fixtures used disposable SQLite databases and a synthetic launcher. They made no provider calls and did not modify the installed Tracker fleet.

The broader local Tracker run passed 47 tests. Its six sync fixture 401s reproduced on clean main `7fc26f6d8f`. Root typecheck also produced the same two Hub desktop alias errors on clean main. Focused typecheck passed. The audit reported no findings on changed paths, and the generated contracts pass. The root registry still reports two unrelated desktop units as stale. Browser coverage is outside the changed CLI and service paths.

The loop stays open until the exact shared landing check arrives. An installed-fleet recovery remains separate from this fixture proof.
