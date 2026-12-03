---
status: planned
shippedIn: null
unitIds: []
owner: null
reviewedAt: null
---

# Needs-you release canary

26 Nov 2026 (eq0hnw, retro ecw4cy). Three Hub releases were marked done although nobody had seen
signed-in production Hub, and web answers did not reach the Tracker. A Hub release now has one
scripted check to run after it is deployed:

    bun scripts/needs-you-canary.ts --release <release item id> [--tap web,mac,iphone]

- For each surface (Hub web, Mac app, iPhone) it raises its own test ask, labelled as a release
  canary, on a new item that never launches a session. The ask names one randomly chosen option.
- Hub web is answered by the script in its own tab of the automation Chrome, on production, by
  opening the Needs you card on the board, then pressing that option in the answer dialog.
  A dialog without option buttons fails.
- Chief of Staff holds a new ask as a draft that no surface shows. The script then alerts Chief of
  Staff once for that test item and waits up to ten minutes for the release before the surface's
  own wait starts. No release, or an ask held until 08:00 Lisbon, is not seen. The script never
  releases an ask.
- A surface named in `--tap` is answered by Daniel by hand. This is the only way for the Mac app
  and the iPhone.
- A surface passes only when the Tracker reads back the expected option and label on an ask
  that was unanswered when the surface was reached.
- Home answers keep `answered_by=Daniel via Hub`. The answering Mac records `answer_origin`
  using local IPC for `mac`, the approved iOS pairing for `iphone`, and the approved browser
  pairing or hosted publisher for `web`. Other paired clients are recorded as `paired-device`.
  The canary requires the origin to match. A correct Home answer with no origin remains
  unconfirmed and holds the release. A mismatched origin fails.
- The Mac Needs you page and iPhone replica intent keep their existing `answered_by` values,
  `daniel` and `Daniel` respectively. These paths still rely on the instruction to use the
  named app. A phone browser counts as Hub web.

- Every test item is closed afterwards, passed or not. A cleanup that fails is not a pass.
- A Tracker restart or release does not end the run: a command the service did not answer is
  repeated for up to five minutes. A refusal is not repeated. If the service stays down longer, the
  check fails. A reply lost after a write can repeat the write: a second note, or a second test item
  that was never flagged, so it asks Daniel nothing but stays open until closed by hand.
- The result is noted on the release item. Unless all three surfaces pass, the release item is
  flagged with an exact ask for Daniel and blocked. A later pass removes only the canary's own
  flag and block.
- The script reads one yes or no from the Hub (whether the browser is signed in). It never reads or
  prints cookies, storage, headers or the account, and takes no screenshot of the live Hub. It
  opens and closes only its own tab and does not sign in.

## Running it

Run it while Chief of Staff is running and outside 22:00-08:00 Lisbon, when released asks are held.
Run it on the computer with the automation Chrome (primary Mac) after every Hub, Mac or iPhone
release, before the release item is marked done. Exit code 0 means all three surfaces passed; 10
means the release item is now held; 1 means the check could not run, so nothing is proven. With
`--tap`, run it while Daniel is free (`--tap-minutes`, default 10 per surface). Stopping it midway
can leave a test item open; close it with `tracker unflag <id>` and `tracker done <id>`.
