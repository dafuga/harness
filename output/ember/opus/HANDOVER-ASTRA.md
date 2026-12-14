# Hub web build: handover to the Astra coordinator

**Update 15:56:** the Scheduled approval and the changed approve command are now committed (`e804bb282d3`, untested, not reviewed by me). Section 4 still describes the state before that. First page: package script still photographing pages, no red step, browser test not started.

Written 14 Dec 2026, 15:54 Lisbon, by the Opus coordinator (tmux `hub-opus-coord`, primary Mac). Daniel decided the change; Chief of Staff (CoS) relayed it. I stay available for questions and steer only the first page's package until CoS says stop.

Goal: the whole Harness web app, built only from parts, components and factories through the harness pipeline, showing Daniel's real data, shipped as previews. Daniel's order: (1) real data, (2) Tasks board with answers on the cards, (3) Scheduled calendar, (4) chat with any agent plus cards, (5) new page frame, (6) private browser pages, (7) remove old code as each piece is replaced.

All paths are relative to `/Users/danielfugere/projects/harness-hub-ember` unless they start with `/` or `~`. "MB2" is `harbor-mbp-2`, hostname `Daniels-MacBook-Pro.local`.

## 1. First page: Needs you + answer form with real data

Time told to CoS: 18:00 live.

State at 15:53:
- Package commit `70529b63b8a4361d45c05f7b655d595028799f72`, checked out in MB2 `~/projects/harness-hub-ember-b`.
- Package folder on MB2: `/tmp/preview-artifacts/v13-live1-candidate` (has `NOT_RELEASED`). `build.tgz` sha256 starts `7d83c006b2ad`.
- Session `auto-yghv0t-r4127` runs three steps in one MB2 slot (task-6237, started 15:46): package script, then `verify-retired-paths.ts`, then the browser test. At 15:54 the package script was still in its own gates, checking the built bundle in a headless browser. The folder was already written.
- **The browser test has not passed yet.** The four result folders in `-b/test-results` are from the old rehearsal at 15:08, not from this package.
- Checked on MB2: type check clean for the package (2 known errors in a Scheduled test, fixed later in `f39989c6e7e`); v13 unit tests green.
- `output/ember/opus/DEPLOY-v13-live1.md` is the corrected DEPLOY.md, read and accepted by me. The DEPLOY.md inside the package folder is the OLD one and contradicts itself.

What runs next:
1. Package script exits 0. The 320 px overlap of "Personal" and "Feedback" is known and accepted for this release.
2. `verify-retired-paths.ts` finds nothing.
3. `packages/hub/tests/e2e/first-real-page-needs-you.spec.ts` passes. It must show invented questions arriving from a fake linked computer, the second confirmation step, and no typed answer sent for deploy, money and secret questions.
4. Look at the pictures in the package's `pictures/` folder (Needs you, answer form, phone).
5. Copy the folder to `~/projects/harness-hub-preview/preview-artifacts/v13-live1/` on the primary, replace DEPLOY.md with the corrected one, compare the `build.tgz` checksum, remove `NOT_RELEASED`. Keep `cloudflare/`, `cloudflare-tmp/` and `output/` together. `node_modules` in the folder is a link into MB2. I have not worked out yet whether the deploy needs it.
6. Send CoS the path and DEPLOY.md, and `tracker alert hkcgxz "<path>"`. CoS runs the deploy in its own session.

Commands (steps 1 to 3 on MB2, in `-b`):
```sh
bun run output/ember/opus/build-v7-preview.ts --real \
  --accepted-file output/ember/opus/accepted/v11.txt,output/ember/opus/accepted/v12.txt,output/ember/opus/accepted/v13.txt \
  --out /tmp/preview-artifacts/v13-live1-candidate
```
The start command for the browser test's server is in hub-neon-builder's window (15:19) and in task-6237. It needs `HUB_PREVIEW_DATA_MODE=live` and invented data only.

Likely red steps:
- Browser test shows sample data: live mode did not reach the page. Follow `resolvePreviewDataMode` and `readFirstRealPageLive` in `packages/hub/src/lib/preview/v13FirstRealPageRuntime.ts`, then the page wrapper in `build-v7-preview.ts`.
- Questions do not appear: look at the fake computer (`linkedComputersFixture`) and `v13LinkedSession.ts`.
- A tap is refused: the Mac counts options from 1 and compares the label (`v12LiveContract.ts`, `classifyTypedAnswer`).
- A picture gate stops: `packages/hub/scripts/collect-part-previews*.ts`. It already accepts small real pictures (`1dfbb4a24bd`).
- Missing file or receipt: stage it on MB2 and repeat the step.
- MB2 slot times out: the tracker stalled. The session retries; it does not go around the slot.
Cause in code or package script: hub-neon-builder fixes it, then repeat from step 1. A new package has a new checksum, so DEPLOY.md changes too.

Deploy order (details and undo in DEPLOY.md): add the exact preview address to the relay's allowed list, deploy with live off, check the Mac app (`40ac2e76a68` or later) and privacy tests, set live for Preview only, deploy the same package again.

## 2. Sessions

| tmux (primary Mac) | Model | Doing now | Owns |
|---|---|---|---|
| `auto-yghv0t-r4127` | Gemini Neon | package + browser test on MB2; only session with the MB2 slot | MB2 `-b`, `output/ember/opus/builds/` |
| `hub-neon-builder` | Gemini Neon | idle, ready for a red step | `output/ember/opus/build-v7-preview.ts`, `packages/hub/src/lib/preview/`, `packages/hub/scripts/collect-part-previews*`, the browser test |
| `hub-neon-code` | Gemini Neon | finishing the Scheduled pin and MB2 command | `src/commands/development-tooling/factory-command/` and its tests |
| `hub-neon-backend` | Gemini Neon | stopped, waiting for questions | linked factory designs, status list, `astra-slice-1/` |
| `hub-live-data` | separate session, not mine | typed-answer fix on the Mac; owns Mac reads, database, migrations | `packages/desktop` reads, PRs on main |

Closed at 14:44: explorer, xplan, planner, tester, hosts.

## 3. Branches and worktrees

- Main worktree: primary, branch `feat/hub-ember-assembly`, HEAD `0ae7ca23a3d` at 15:53 plus this file. About 1,034 commits ahead of `origin/main` (merge base `dba6e91714`). About 1,500 untracked and 79 changed files belong to the build (receipts, pictures, generated files): no clean, reset, stash or "add all" there. Commit with explicit paths.
- MB2: `-b` at `70529b63b8a` (package), `-c` at `f39989c6e7e` (my test checkout, free to use).
- Primary, idle: `harness-hub-ember-run-a` to `-run-j`, `harness-hub-ember-plans`, `/tmp/hub-xplan` (branch `feat/hub-xplan`, 29 own commits; 5 uncommitted receipts saved in `private-browsers-drafts/`), `/tmp/hub-backend`. Previews: `~/projects/harness-hub-preview`.
- **NOT on GitHub:** this whole branch, its plans and its receipts. The repo is public and the history holds private material, so it must not be pushed. Code lands through fresh small branches from `origin/main`.
- **NOT in git at all:** `build-v7-preview.ts` (backup `build-v7-preview.1507.bak.ts` is older than today's fixes), `accepted/*.txt`, `builds/`, most of `output/ember/opus/`. Copy them to any new working place; losing them loses the accepted state.
- Commits reach MB2 as a git bundle (section 6).
- Merged to main today: #1927, #2022, #2025, #2027, #2031, #2038, #2040.

## 4. Accepted, and still to build

Accepted lists: `output/ember/opus/accepted/v11.txt`, `v12.txt`, `v13.txt` (name, receipt folder, hash).
- Shared parts: ActionButton, InlineNotice, StatusPill, FeedbackWidget. PageHeading, HubPagesShell and ChiefOfStaffWidget are still the v12.1 versions.
- Pages: Home, Needs you, answer form, Tasks, Task detail, Reminders, Agents, Projects, Project detail, Plans, Settings, Vault, Parts, Pages, Components, Factories.
- In v13.txt but not shipped ("Coming soon"): ProjectPageDetail, ProjectComponentDetail, ProjectFactoryDetail, because their history has no data source.

Still to build, in my order:
1. `ReadOpenAsksLinked` (item rkg592), the first linked factory. Needs a fresh plan. Check that the fix for `crc98g` (a `tracker:read` sample with no scripted reply) is in the MB2 checkout; it has not had a real run. If that run fails, CoS wants to hear it before a third try the same way. Commands in hub-neon-backend's window (15:27). Then, under 8egm8j: SubmitAnswerLinked, ReadTasksBoardLinked, ReadTaskDetailLinked, ReadAgentsLinked, ReadPlansLinked, ReadRemindersLinked. The first page moves to factories once the same tests pass.
2. Scheduled calendar: plan with the shared parts approved by me, planSha256 `2788b7986334…`, committed in `0ae7ca23a3d`. The approval is NOT recorded yet: at 15:54 the approve command could not handle a page plan, and hub-neon-code was changing `factoryPlanApproval.ts` (uncommitted, untested). That file is a gate: review the change and check that the build verifies the same hash before using it. Pin and MB2 command follow from hub-neon-code; see `scheduled-build-order.md`. Build fresh; the old run 103505 no longer fits.
3. Tasks board page (pin ready). Uses the one status and colour list, `workStatusCatalog.ts` (`ad77fd1af9e`, tests green).
4. HubPagesShell (item 8wbya5): also fixes the 320 px overlap and can give Needs you a menu entry, which is missing today.
5. Chat, in the order of `chat-build-order.md`. UndoBar, QuotedMessage, RecipientRows and SourceHeader have current pins.
6. Explorer detail pages, Reminders wording, private browser pages (view and "End session" only; not switched on).
7. Merge main into this branch and reindex. One full check on main is still owed; known failure: `check:e2e-list` misses `test/credential-vault-ios-phone-sign-in.e2e.test.ts`.

Astra slices, approved by CoS:
- Slice 3, first, started by CoS on the NUC as a PR on main: the board, agents and reminders reads still load the Tracker's full 65 MB. Those pages stay off until that is fixed and installed.
- Slice 1: live data for Tasks board and task detail, new files in `packages/hub/src/lib/preview/tasks-live/`. Folder `output/ember/opus/astra-slice-1/` has the contracts, GAPS.md, RULES.md and reference code (I have not read them). Still missing: comments in `reference/` cleaned of names, hostnames and tracker ids, and the empty `contracts-2/` removed.
- Slice 2: the same for Agents, Plans and Reminders, in `lists-live/`. Folder `output/ember/opus/astra-slice-2/` has contracts, GAPS.md and RULES.md (not read by me), but no reference code.
- Neither folder has had its privacy check. CoS requires one by a helper before anything goes to the NUC, which is Greymass's computer: only code, contracts and invented data.

## 5. Rules that cost us time or safety when broken

Pipeline
- No hand edits to pages, components or factories. If a command can't do it, fix the command with a test (Daniel's rule).
- One factory does one operation. Linked factories run on the Mac (read, filter) and in the browser (decrypt, shape); the web server only passes encrypted data.
- A changed plan has a new hash: approve, commit and renew the pin, then build fresh. Old runs can't resume.
- Accepted parts inside another part are locked byte for byte. Every step must pass on the plan and the locked list; five places that forgot cost us most of the afternoon (`inner-parts-audit.md`).
- Before a third try of a failing step, replay it on MB2 with real data (`replay/`): red on the old version, green on the fix.
- A receipt can hold a refused and a repaired version. The right hash is the one in `TestFactory/live/run-receipt.json`.
- Judge and forward only `proof-artifacts` pictures; `part-*` folders hold refused attempts.
- Look at pictures yourself before accepting. Save new sheets in `output/show/<HHMMSS>/<Name>/` and `tracker alert 9b29r4`.
- A red step goes straight to the helper who can fix it. A report in a session's own window reaches nobody; that cost 12 minutes today.

Computers
- CoS stop since 11:34, not lifted: no builds, tests or new worktrees on the primary. It is short of memory and its tracker can stall. Nobody but CoS restarts the tracker.
- MB2 heavy work needs the tracker slot, load below 15, 60 GB free disk (it had exactly 60 at 15:53) and 25 % free memory. CoS reserved MB2 for this package until the browser test passes.
- Ember is signed in only on the primary and the login must not be copied. MB2 builds use `gemini-4-hydrogen`, with the reason "primary out of memory" in the receipt. Gemini stops at 87 % of its weekly limit.

Privacy and safety
- Real data comes only over the encrypted device connection, never the `hub_*` cloud tables. Do not turn on `HARNESS_HUB_HOME_PUBLISH`, apply migrations 0011 to 0013, or copy tracker data to the cloud (CoS, gs20ra).
- No whole-snapshot reads. No sample values in live mode.
- Hidden items leave no count and no hint. A missing note or reason is normal and is never explained.
- Deploy, money and secret questions: only a tap with the visible second step. Typed answers stay off (`typedAnswersForConfirm = false`) until Hub-live-data's fix is installed, because the Mac accepts them unconfirmed today.
- Sending drafts needs Daniel's own approval; draft pages stay on sample data. Vault shows request details only, never values, and approval is only on the phone.
- Tests and pictures use invented data only. No real content in logs, notes or tracker text.
- The coordinator never deploys. Production stays untouched. The relay gets exactly one added address, together with the first live package.
- Questions for Daniel go to CoS with `tracker alert`.

## 6. Commands used most

```sh
# message a helper (checks that the text arrived; "UNCONFIRMED" often just means queued)
zsh output/ember/opus/tools/send.sh <tmux-session> <text-file>
# read a helper's window
tmux capture-pane -p -J -S -60 -t <tmux-session> | grep -v '^\s*$' | tail -40
# watch commits and idle helpers / the package on MB2
bash output/ember/opus/tools/mon-light.sh
bash output/ember/opus/tools/mon-pkg2.sh

# bring commits to MB2 and test them there (no slot needed for small runs)
git branch -f tmp/x <commit> && git bundle create /tmp/x.bundle <commit-MB2-has>..tmp/x && git branch -D tmp/x
scp /tmp/x.bundle harbor-mbp-2:/tmp/
# then on MB2, in ~/projects/harness-hub-ember-c:
git fetch /tmp/x.bundle tmp/x && git checkout --detach FETCH_HEAD
bun x tsc --noEmit
bun x vitest run --maxWorkers=2 <files>     # never with an empty list: that runs everything

# a build on MB2: auto-yghv0t-r4127 runs this, it has the slot
#   --prepare-host harbor-mbp-2 --commit <full hash>, then the build command with --build-host harbor-mbp-2

# tracker
tracker alert 9b29r4 "<one line>"     # progress and new sheets
tracker alert hkcgxz "<package path>" # a package is ready
tracker note 9b29r4 "<checkpoint>"    # about every 30 minutes
tracker land <id> <PR> --direct       # merge to main
```
Old, known test failures on MB2: `mb2-test-baseline.md` and `/tmp/q-old.txt` on MB2. Earlier state: `checkpoint-1507.md`.

## 7. Open points

- Daniel reaches Needs you only by direct link until the new page frame is in.
- Hub-live-data proposed two steps for typed answers: first a confirm step everywhere, then a Mac that refuses unconfirmed ones. CoS decides.
- A question's text that names a deleted item is fixed by the Mac app from `40ac2e76a68`; CoS was installing it at 15:47.
- ActionButton opens internal links in a new tab; the prompt is fixed, the part gets it at its next build.
- Tracker items: 9b29r4 (coordination), hkcgxz (previews), 8egm8j and rkg592 (linked factories), nx9t6n (InlineNotice, done), ymk7rm (Scheduled), 8wbya5 (page frame), x7t8pc (phone faults).
