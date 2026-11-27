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

    bun scripts/needs-you-canary.ts --release <release item id> [--tap web,mac,iphone] --native-readiness <path>

- For each surface (Hub web, Mac app, iPhone) it raises its own test ask, labelled as a release
  canary, on a new item that never launches a session. The ask names one randomly chosen option.
- Hub web is answered by the script in its own tab of the automation Chrome, on production, by
  pressing that option on the "Blocked - needs you" row. A row without option buttons fails.
- A surface named in `--tap` is answered by Daniel by hand. This is the only way for the Mac app
  and the iPhone.
- Each native surface has its own preflight note on the release item before the script creates
  its test ask. The note records the installed build, approved Google session, and observations
  for both production Tracker hops. Missing evidence is `unverified` for that surface. Other
  surfaces still run, and the release stays held.
- Immediately after each flag, the script queues a `tracker alert` on the release item for the
  release coordinator (Chief of Staff). It includes the surface, test item, option and UTC
  deadline. A successful receipt confirms that Tracker queued the notice, while device receipt
  is a separate observation. A failed or late receipt fails that surface and closes its ask.
  The script submits each live alert once because a lost reply can follow a successful write.
- A human answer absent at the deadline is `not-seen`. The script reports that delivery of
  that particular ask to the device is unconfirmed. Preflight establishes readiness at the
  time of observation. A scripted web check reports a missing row separately from a click
  that produced no Tracker answer.
- A surface passes only when the Tracker then reads back its own app's `answered_by`, with
  `answer_option` and `answer` equal to the named option, on an ask that was unanswered when the
  surface was reached. `answered_by` is `Daniel via Hub` for Hub web, `daniel` for the Mac app and
  `Daniel` for the iPhone. `test/needs-you-canary-answer-paths.test.ts` reads each from that app's
  write code, so a change there fails the test.
- `answered_by` names the write path, not the device or the person's hands. A Hub tap in a phone
  browser reads as Hub web, and `daniel` is also what `tracker answer` writes without `--by`, so the
  Mac result also rests on the instruction.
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

Run it on the computer with the automation Chrome (primary Mac) after every Hub, Mac or iPhone
release, before the release item is marked done. Exit code 0 means all three surfaces passed; 10
means the release item is now held; 1 means the check could not run, so nothing is proven. With
`--tap`, run it while Daniel is free (`--tap-minutes`, default 10 per surface). Stopping it midway
can leave a test item open; close it with `tracker unflag <id>` and `tracker done <id>`.

### Native readiness observations

The coordinator records observations from the actual installed app on the approved production
device in a dedicated JSON file outside the repository. Use the same release ID or prefix passed
to `--release`. The script rereads this file before each native surface, so refresh that surface
if an earlier window uses up the 15-minute validity period. Omit a surface or field when there is
no supported observation for it. Synthetic data is for isolated fixtures only.

Example structure with only the Mac observation present:

```json
{
	"release": "release-item-id",
	"mac": {
		"installedBuild": "086d959532",
		"observedAt": "2026-11-27T18:00:00.000Z",
		"route": "production",
		"session": "google-approved",
		"receive": "fresh-inbox",
		"write": "device-acknowledged",
		"answerItem": "sample0123"
	}
}
```

Use the installed version/build number or immutable build revision. Record the signed-in and
approved state through the supported Google device path and confirm that the app is showing fresh
production Tracker data. For the write hop, use `answer-available` only when an installed app
positively reports production answer eligibility. A signed-in session, recent inbox, visible
option, or queued write alone does not establish eligibility. Where an authorized on-device
answer is available as a readiness acknowledgment, use `device-acknowledged` and give its item
ID. The canary reads back a recent authoritative answer from the expected write path. The
coordinator still needs to observe which installed device submitted it. Record an observed
absent grant as `missing-grant`. Use the same fields under `iphone` for the iPhone.

Release B has no verified stock native write-readiness signal. Use the supported installed-device
path after zgfvhk and the release owner's authorization. Keep the receipt to the fields above and
use no manual phone provisioning, credentials, account identifiers or settings dumps.
