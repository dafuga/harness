# Tracker capacity waits

Use a typed wait when host or check capacity is the only thing stopping a task. Record the task owner, the exact retry computer, the next scheduled recheck time, and the required `focused` or `release` scope. Each prerequisite names its own computer. The owner on the wait must match the task owner.

```sh
tracker block hbmb8g --machine-wait '{
  "owner": "Harness Coder",
  "launchHost": "daniel-primary-mbp",
  "nextCheck": "2026-11-27T20:01:00Z",
  "scope": "focused",
  "prerequisites": [
    {"kind": "host-reachable", "host": "harbor-mbp-2"},
    {"kind": "runner-headroom", "host": "harbor-mbp-2"},
    {
      "kind": "check-receipt",
      "host": "harbor-mbp-2",
      "request": "d7508bd9-3147-449b-a2ce-0c8f5ab54e4e",
      "commit": "442aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
    }
  ]
}'
```

The example uses synthetic receipt identifiers. Use the request ID printed by the shared check queue and the full candidate SHA. The request must be submitted with `--exact` and the same Tracker item. The receipt must pass at that exact SHA in the requested scope. A failed, cancelled, combined-tree or unknown-scope result keeps the wait pending.

Reachability comes from the signed Tracker link for the named host. Runner headroom also requires an enabled automatic launcher, a recent heartbeat, capacity for a session, and clearance from the fleet resource guard. A task that depends on a distinct SSH, active-viewer, release approval, or security gate must remain manually blocked until that gate clears. A manual block takes precedence over a previously registered capacity wait. Existing free-text blocks have no automatic retry.

The hub checks as new fleet reports arrive and on its regular supervisor tick. Thirty minutes after the scheduled recheck, a missing exact receipt produces a deduplicated Chief of Staff alert. When every prerequisite clears, Tracker submits one recovery launch to its normal admission path, pins the requested computer and adds the check scope or matching receipt to the launch brief. The wait itself neither starts a check nor grants a release or deployment.
