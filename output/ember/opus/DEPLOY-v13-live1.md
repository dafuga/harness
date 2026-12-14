# Hub v13-live1 · Opus preview only (verified preview package, deployment pending)

## Verification on the isolated app on harbor-mbp-2

- The same `build.tgz` passed all 10 browser cases with invented linked data. They include the blocked typed answer followed by an option tap without a reload, fresh confirmation after failure, and refusal of synthetic confirmation.
- The headless checks passed for 60 smoke routes and 179 direct links, including 102 factory tiles. Sample interactions made zero writes. The smoke run made zero relay requests. The worker check passed and 437 files had no retired paths.
- The visual acceptance report has 17 failures, all for the same 320 px Personal and Feedback overlap accepted for live1 in HANDOVER-ASTRA.md. Keep the original `verify-report.json`. On the 390 px initial screen the floating Chief button also overlaps the right edge of the last answer control. The label and center remain visible.
- All 1,470 files in the three deploy directories matched the tested tree. The sorted relative path and content digest is `54c5ae23d33f80820898a0da77185b182021bf3beeb23123b0727e4b714e2e62`.
- At 17:01 Chief of Staff recorded the installed Mac revision and two matching hidden-list checks on `ztnjj1`. The coordinator has not tested live data. Keep the installed-app check in force if the revision changes.
- The web runtime blocks typed sensitive answers. The installed Mac writer alone does not enforce that refusal. Keep the web restrictions in place.

## What's new / how to test

1. Open [Needs you](https://hub-fmpprv.dafuga-harness.pages.dev/preview/needs-you) once Step 4 is complete — you should see your real Mac questions over the encrypted link (no `Sample data` pill, no personal items).
2. Tap an option on a normal question and submit — you should see `"Answer sent"` only after your Mac confirms delivery.
3. On a `deploy`, `money`, or `secret` question, `"Please answer this one on your Mac or phone"` appears before typing: typed answers are not sent, while tapping an option works after the explicit second confirmation step.
4. Right after installing the Mac app, the page may briefly say `"Your Mac could not read the Tracker. Try again."` — it retries automatically (5 s → 60 s) and keeps the last good list with `"Shown as of HH:MM"` if a later read fails.
5. Other pages (`/preview/home`, `/preview/tasks`, `/preview/reminders`, etc.) show `"Not connected here yet"` in live mode because they are not wired yet (zero sample rows, zero fake zeros).

## Not in here yet

- Tasks board, calendar (`Scheduled` stays on `v12.1`), new chat (`ChiefOfStaffWidget` stays on `v12.1`), new page frame (`HubPagesShell` stays on `v12.1`), and live reads for pages other than `Needs you`.
- Unready routes (`Coming soon`): Scheduled, ProjectPageDetail, ProjectComponentDetail, ProjectFactoryDetail.

## Temporary connections for tonight

Only Needs you is enabled by this package. The remaining rows track later packages. Each replacement must pass its existing connector tests, linked privacy tests and zero-plaintext guard before activation.

| Connection | Replacement |
| --- | --- |
| Needs you list and question | temporary, to be replaced by factory ReadOpenAsksLinked |
| Needs you answer | temporary, to be replaced by factory SubmitAnswerLinked |
| Mac narrow reads in #2041 | temporary, to be replaced by factories ReadTasksBoardLinked, ReadAgentsLinked and ReadRemindersLinked |
| Tasks and detail (as9253) | temporary, to be replaced by factories ReadTasksBoardLinked, ReadTaskDetailLinked and SubmitAnswerLinked |
| Lists (cnypdr) | temporary, to be replaced by factories ReadAgentsLinked, ReadPlansLinked and ReadRemindersLinked |
| Chief of Staff chat (erda1v) | temporary, to be replaced by factories ReadChiefMessagesLinked and SendChiefMessageLinked |
| Home totals (n33zbj) | temporary, to be replaced by results from ReadOpenAsksLinked, ReadTasksBoardLinked, ReadAgentsLinked and ReadRemindersLinked |
| Menu checks (79qfbh) | temporary checks for the generated HubPagesShell component. Navigation is local and has no backend read. |

## Needed for live (turnkey deploy order & rollback — no secrets here)

1. **Step 1 — Check the existing configuration. Leave the production relay unchanged.**
   - Chief of Staff skipped the relay change on `ztnjj1`. Do not edit the origin list or any production setting.
   - Verify production Hub `09c83f2c` stays unchanged. If the existing relay refuses this preview, keep live mode off and report the failure on `ztnjj1`.
2. **Step 2 — Deploy this package with `HUB_PREVIEW_DATA_MODE` still OFF (`unset` or `sample`):**
   - Verify `REMOTE_HOSTS` and `HARNESS_RELAY_ORIGIN` are bound on `dafuga-harness` **Preview** (`hub-fmpprv`); keep `HUB_PREVIEW_DATA_MODE` unset / `sample` at this first deploy.
   - Sample mode makes **0 requests** to `/api/remote/*` or `harness-relay` (verified by `fastSmoke`).
   - *Rollback Step 2:* redeploy `v13-rc3` (see Rollback section below).
3. **Step 3 — All checks are required before enabling live mode on any page**
   - Sample mode may ship earlier. Keep live mode off until Chief of Staff records the installed, running Mac app commit on `ztnjj1`. Verify that revision includes **both k1fr3r (#2042) and #2041**. Commit `40ac2e76a68` alone is insufficient. Both changes are on main at `11d4d0b7ec865c8f8b234292d204d4338b82399c`. After installation, require the hidden-list comparison on `ztnjj1` to report **0 missing and 0 extra** before enabling live mode.
   - Require the privacy tests on the installed revision. Add each of `personal`, `dad`, `family`, `doc`, `claire`, `boating`, `coach`, `life-coach` and `recruiting` separately as an agent and as a project in invented fixtures. Compare against the same fixtures without those rows. Exclude their descendants too. Visible rows, counts, timestamps and page totals must match. Check every live page, including Home. An unreadable filter must refuse the read.
   - **Scope:** ONLY `Needs you` (`NeedsYouList` + `NeedsYouAnswer`) is wired for live reads in `v13-live1`; all other pages show `"Not connected here yet"` because they are not wired yet.
   - Confirm the PR #2022 privacy & linked-read tests pass on the deployed commit:
     ```sh
     (cd packages/hub && bun x vitest run test/utils/hub-linked-open-asks.test.ts test/utils/hub-linked-answers.test.ts test/services/networking-security/linked-reads.test.ts) &&
     (cd packages/desktop && bun x vitest run test/services/remote-device-home.test.ts)
     ```
4. **Step 4 — Switch `HUB_PREVIEW_DATA_MODE=live` on Preview and redeploy the SAME package:**
   - Only after Steps 1–3 pass.
   - **Where to set it:** Cloudflare Dashboard → Workers & Pages → `dafuga-harness` → Settings → Variables and Secrets → **Preview** ONLY (**never** Production).
   - **Redeploy required (Cloudflare Pages env vars apply only to new deployments):** redeploy the exact same frozen `v13-live1` package (zero rebuild):
     ```sh
     cd /Users/danielfugere/projects/harness-hub-preview &&
     echo '0a9110a0e04138c609ac3d955fb049774bdb4a0bdae28aec998812d36788c7e1  preview-artifacts/v13-live1/build.tgz' | shasum -a 256 -c - &&
     ./node_modules/.bin/wrangler pages deploy preview-artifacts/v13-live1/cloudflare --project-name dafuga-harness --branch hub-fmpprv --commit-hash 4cd17b383a07604895310c48fd2665a7d3979f51 --commit-message "Hub v13-live1 enable live mode" --commit-dirty=true
     ```
   - **Verify Production is unchanged:** confirm `Production` deployment remains `09c83f2c`, `Production` Variables and Secrets has no `HUB_PREVIEW_DATA_MODE`, and production Hub loads normally.
   - **Post-Step-4 live check (do NOT write down or photograph any real content):** open `https://hub-fmpprv.dafuga-harness.pages.dev/preview/needs-you` and confirm only: list is visible (or retries automatically if Tracker is still warming up), no `Sample data` pill, question count is plausible, no personal items appear.
   - *Rollback Step 4:* unset `HUB_PREVIEW_DATA_MODE` (or set it to `sample`) under **Preview** only, then redeploy the exact same frozen `v13-live1` package using the same `shasum` + `wrangler pages deploy` command above (and re-check Production `09c83f2c` is unchanged).
- **Phone clearance (`x7t8pc`):** `.v7-page-frame` includes `120px` bottom padding on `<= 640px` so `"Submit answer"` scrolls completely clear of the floating Chief button.

> **Live mode is OFF at the first deploy (Step 2) and is turned ON in Step 4 after Steps 1–3 pass.**
> - `v13-live1` reads Cloudflare Pages runtime env var `HUB_PREVIEW_DATA_MODE` per request (default `sample`, never hardcoded at build time and not set in `wrangler.jsonc`).
> - Static preview pictures under `packages/hub/static/part-previews/` are always generated from Sample mode / accepted TestFactory proofs, never from live data.

Project `dafuga-harness` on Cloudflare Pages, nonproduction branch `hub-fmpprv`. Use [the branch alias](https://hub-fmpprv.dafuga-harness.pages.dev/preview). Do not use a deployment hash URL for Google login. v13-rc3 (`fc764c39`, sample mode; never v7/v8/v9 — those lacked the staging origin override) is the prior preview. Keep it for rollback. Production `09c83f2c` must remain untouched.

## What is new against v13-rc3

- **Accepted `v13` parts (20):** `FeedbackWidget`, `ActionButton`, `StatusPill`, `InlineNotice`, `Home`, `NeedsYouList`, `NeedsYouAnswer`, `Tasks`, `TaskDetail`, `Reminders`, `Agents`, `Projects`, `ProjectDetail`, `Plans`, `Settings`, `Vault`, `ProjectParts`, `ProjectPages`, `ProjectComponents`, `ProjectFactories`.
- **Kept from `v12.1` (3):** `HubPagesShell`, `PageHeading`, `ChiefOfStaffWidget` (generated directly from the receipt table below).
- **Live wrapper & retired-path cleanup:** `InlineNotice` + `ActionButton` render live states (loading, not connected, connection lost, error + Try again); retired `SyncHubTables` / `hub_*` paths removed; 120px phone bottom clearance above the floating Chief button.

## Page receipts & data modes

- **Included pages (16):** Home (sample), NeedsYouList (sample, live via HUB_PREVIEW_DATA_MODE=live), NeedsYouAnswer (sample, live via HUB_PREVIEW_DATA_MODE=live), Tasks (sample), TaskDetail (sample), Reminders (sample), Agents (sample), Projects (sample), ProjectDetail (sample), Plans (sample), Settings (sample), Vault (sample), ProjectParts (sample), ProjectPages (sample), ProjectComponents (sample), ProjectFactories (sample)
- **Not ready / Coming soon (4):** Scheduled, ProjectPageDetail, ProjectComponentDetail, ProjectFactoryDetail

| Page | Route | Receipt status | Data mode | Model | Code SHA256 | Receipt path | Version | Fallback reason |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| HubPagesShell | shell | PASSED | - | gemini-4-hydrogen-medium | `e35af7afeefa` | /Users/danielfugere/projects/harness-hub-ember-b/output/ember/opus/builds/000005/HubPagesShell/run-receipt.json | kept from v12.1 | not yet in v13.txt; kept from v12.1 |
| PageHeading | shared | PASSED | - | gemini-4-hydrogen-high | `73fbcbb72420` | /Users/danielfugere/projects/harness-hub-ember-b/output/ember/opus/builds/003118/PageHeading/run-receipt.json | kept from v12.1 | not yet in v13.txt; kept from v12.1 |
| ChiefOfStaffWidget | shell-dock | PASSED | sample | muse-ember-1.1 | `43df97aee97a` | /Users/danielfugere/projects/harness-hub-ember-b/output/ember/opus/builds/030004/ChiefOfStaffWidget/resume-032703/resume-033413/run-receipt.json | kept from v12.1 | not yet in v13.txt; kept from v12.1 |
| FeedbackWidget | shell-topbar | PASSED | sample | muse-ember-1.1 | `b04f0d8a6df6` | /Users/danielfugere/projects/harness-hub-ember-b/output/ember/opus/builds/060811/FeedbackWidget/resume-081411/run-receipt.json | v13 | accepted in v13.txt |
| ActionButton | shared | PASSED | - | gemini-4-hydrogen-high | `b03066194b31` | /Users/danielfugere/projects/harness-hub-ember-b/output/ember/opus/builds/140700/ActionButton/resume-141610/run-receipt.json | v13 | accepted in v13.txt |
| StatusPill | shared | PASSED | - | muse-ember-1.1 | `8f7b6bceec41` | /Users/danielfugere/projects/harness-hub-ember-b/output/ember/opus/builds/112500/StatusPill/run-receipt.json | v13 | accepted in v13.txt |
| InlineNotice | shared | PASSED | - | gemini-4-hydrogen-medium | `88d6342ce993` | /Users/danielfugere/projects/harness-hub-ember-b/output/ember/opus/builds/143500/InlineNotice/resume-151807/run-receipt.json | v13 | accepted in v13.txt |
| Home | `/preview/home` | PASSED | sample | muse-ember-1.1 | `efc729e52cdb` | /Users/danielfugere/projects/harness-hub-ember-b/output/ember/opus/builds/091605/Home/run-receipt.json | v13 | accepted in v13.txt |
| NeedsYouList | `/preview/needs-you` | PASSED | sample | muse-ember-1.1 | `c587f55c2fa8` | /Users/danielfugere/projects/harness-hub-ember-b/output/ember/opus/builds/084540/NeedsYouList/resume-085507/run-receipt.json | v13 | accepted in v13.txt |
| NeedsYouAnswer | `/preview/needs-you/:itemId` | PASSED | sample | gemini-4-hydrogen-high | `84ca43eae1e9` | /Users/danielfugere/projects/harness-hub-ember-b/output/ember/opus/builds/162500/NeedsYouAnswer/resume-162440/run-receipt.json | v13 | accepted in v13.txt |
| Tasks | `/preview/tasks` | PASSED | sample | muse-ember-1.1 | `88ad266333e9` | /Users/danielfugere/projects/harness-hub-ember-b/output/ember/opus/builds/063441/Tasks/resume-064456/resume-084243/run-receipt.json | v13 | accepted in v13.txt |
| TaskDetail | `/preview/tasks/:id` | PASSED | sample | muse-ember-1.1 | `0b1a2785940a` | /Users/danielfugere/projects/harness-hub-ember-b/output/ember/opus/builds/082800/TaskDetail/resume-083450/run-receipt.json | v13 | accepted in v13.txt |
| Reminders | `/preview/reminders` | PASSED | sample | muse-ember-1.1 | `67e7feb73d31` | /Users/danielfugere/projects/harness-hub-ember-b/output/ember/opus/builds/065206/Reminders/resume-072452/run-receipt.json | v13 | accepted in v13.txt |
| Agents | `/preview/agents` | PASSED | sample | muse-ember-1.1 | `4e82944c0b75` | /Users/danielfugere/projects/harness-hub-ember-b/output/ember/opus/builds/085130/Agents/run-receipt.json | v13 | accepted in v13.txt |
| Projects | `/preview/projects` | PASSED | sample | muse-ember-1.1 | `2faa1bc90a6f` | /Users/danielfugere/projects/harness-hub-ember-b/output/ember/opus/builds/085750/Projects/resume-090638/run-receipt.json | v13 | accepted in v13.txt |
| ProjectDetail | `/preview/projects/:id` | PASSED | sample | muse-ember-1.1 | `cb97dfda1c55` | /Users/danielfugere/projects/harness-hub-ember-b/output/ember/opus/builds/090915/ProjectDetail/run-receipt.json | v13 | accepted in v13.txt |
| Scheduled | `/preview/scheduled` | REJECTED (ui-local: loadError (calendar-status), loading (calendar-status), referenceDate (calendar-clock), openChatUnavailableReason (calendar-detail), view (calendar-view), view (calendar-view), rangeLabel (calendar-range), rangeLabel (calendar-range), days (calendar-days), days (calendar-days), hours (calendar-hours), hours (calendar-hours), blocks (calendar-blocks), blocks (calendar-blocks), now (calendar-now), now (calendar-now), agenda (calendar-agenda), agenda (calendar-agenda), month (calendar-month), month (calendar-month), earlierWithoutResultCount (calendar-earlier), earlierWithoutResultCount (calendar-earlier)) | coming-soon | muse-ember-1.1 | `6729483025e2` | /Users/danielfugere/projects/harness-hub-ember-b/output/ember/opus/builds/024726/Scheduled/run-receipt.json | - | not accepted yet; coming soon |
| Plans | `/preview/plans` | PASSED | sample | muse-ember-1.1 | `16a210ce737f` | /Users/danielfugere/projects/harness-hub-ember-b/output/ember/opus/builds/092425/Plans/run-receipt.json | v13 | accepted in v13.txt |
| Settings | `/preview/settings` | PASSED | sample | muse-ember-1.1 | `07cc5a430906` | /Users/danielfugere/projects/harness-hub-ember-b/output/ember/opus/builds/061315/Settings/resume-091310/run-receipt.json | v13 | accepted in v13.txt |
| Vault | `/preview/vault` | PASSED | sample | muse-ember-1.1 | `58d4b47741e4` | /Users/danielfugere/projects/harness-hub-ember-b/output/ember/opus/builds/092725/Vault/resume-101056/run-receipt.json | v13 | accepted in v13.txt |
| ProjectParts | `/preview/projects/:id/parts` | PASSED | sample | muse-ember-1.1 | `19476944521d` | /Users/danielfugere/projects/harness-hub-ember-b/output/ember/opus/builds/093815/ProjectParts/resume-094202/run-receipt.json | v13 | accepted in v13.txt |
| ProjectPages | `/preview/projects/:id/parts/pages` | PASSED | sample | muse-ember-1.1 | `0f88b720193d` | /Users/danielfugere/projects/harness-hub-ember-b/output/ember/opus/builds/093040/ProjectPages/run-receipt.json | v13 | accepted in v13.txt |
| ProjectPageDetail | `/preview/projects/:id/parts/pages/:partId` | REJECTED (ui-local: history (read-part-history), entries (read-part-history)) | coming-soon | muse-ember-1.1 | `bf35f6cc3a72` | /Users/danielfugere/projects/harness-hub-ember-b/output/ember/opus/builds/063015/ProjectPageDetail/resume-092131/run-receipt.json | - | not accepted yet; coming soon |
| ProjectComponents | `/preview/projects/:id/parts/components` | PASSED | sample | muse-ember-1.1 | `abf17f4084d2` | /Users/danielfugere/projects/harness-hub-ember-b/output/ember/opus/builds/093320/ProjectComponents/run-receipt.json | v13 | accepted in v13.txt |
| ProjectComponentDetail | `/preview/projects/:id/parts/components/:partId` | REJECTED (ui-local: history (read-part-history), entries (read-part-history)) | coming-soon | muse-ember-1.1 | `9f15ce2e7d6b` | /Users/danielfugere/projects/harness-hub-ember-b/output/ember/opus/builds/064802/ProjectComponentDetail/resume-092957/run-receipt.json | - | not accepted yet; coming soon |
| ProjectFactories | `/preview/projects/:id/parts/factories` | PASSED | sample | muse-ember-1.1 | `fb3157dbfd21` | /Users/danielfugere/projects/harness-hub-ember-b/output/ember/opus/builds/082000/ProjectFactories/resume-083100/run-receipt.json | v13 | accepted in v13.txt |
| ProjectFactoryDetail | `/preview/projects/:id/parts/factories/:partId` | REJECTED (ui-local: history (read-part-history), entries (read-part-history)) | coming-soon | muse-ember-1.1 | `4767d1b25539` | /Users/danielfugere/projects/harness-hub-ember-b/output/ember/opus/builds/062132/ProjectFactoryDetail/resume-082457/run-receipt.json | - | not accepted yet; coming soon |

## Known faults

- **320 px phone top bar (known fault):** `Personal` [134..217] overlaps `Feedback` [208..252] by 9×27 px on 320 px screens while `HubPagesShell` remains on `v12.1`.
- **Navigation in live mode (no path without direct link):** `HubPagesShell` (`v12.1`) has no `"Needs you"` entry in the side menu, and in live mode `Home` shows `"Not connected here yet"` (no `Open inbox` tile). Use the direct link: `https://hub-fmpprv.dafuga-harness.pages.dev/preview/needs-you`.
- **Chief of Staff chat (`030004`, `43df97aee9`):** Says `"linked"` in sample mode, status dot stays green with `"No computer linked"`, and time divider renders raw `HH:MM` (fix in `v13`).
- **Explorer tile `"Ask answer form"` (`AskAnswerForm`):** Uses a crop of the form from the populated `NeedsYouAnswer` page picture rather than the standalone component picture (whose sample had an option without text).
- **Unready pages:** All pages without a full passed, coordinator-accepted receipt show `Coming soon`.

## Preflight

- Confirm authenticated Wrangler account, project `dafuga-harness`, branch `hub-fmpprv`, and unchanged production `09c83f2c`.
- Confirm Preview auth/origin bindings (names only, never secret values): `HARNESS_ENVIRONMENT=staging`, `HARNESS_PUBLIC_ORIGIN`, `HARNESS_SESSION_SECRET`, `HARNESS_GOOGLE_CLIENT_ID`, Pages assets, `nodejs_compat`.
- Confirm `HUB_PREVIEW_DATA_MODE` is **unset or `sample`** for the Step 2 first deploy (turned ON only in Step 4 after Steps 1–3 pass).
- Deploying this package does not run migrations and does not overwrite `HUB_PREVIEW_DATA_MODE`.
- **Bundle structure (same as v6):** `cloudflare-tmp/` and `output/` alongside `cloudflare/` are required runtime sibling dependencies imported by `cloudflare/_worker.js` (`../output/server/index.js` and `../cloudflare-tmp/manifest.js`); keep all three directories together when deploying `preview-artifacts/v13-live1/cloudflare`.
- Authorized Google JS origin remains `https://hub-fmpprv.dafuga-harness.pages.dev`.

## Deploy from the primary Mac

Artifact frozen from commit `4cd17b383a07604895310c48fd2665a7d3979f51`. Do not rebuild.

```sh
cd /Users/danielfugere/projects/harness-hub-preview &&
echo '0a9110a0e04138c609ac3d955fb049774bdb4a0bdae28aec998812d36788c7e1  preview-artifacts/v13-live1/build.tgz' | shasum -a 256 -c - &&
./node_modules/.bin/wrangler pages deploy preview-artifacts/v13-live1/cloudflare --project-name dafuga-harness --branch hub-fmpprv --commit-hash 4cd17b383a07604895310c48fd2665a7d3979f51 --commit-message "Hub v13-live1 verified Ember pages" --commit-dirty=true
```

## Verify before sharing

1. **Real-alias auth challenge check FIRST (before sharing):** on `https://hub-fmpprv.dafuga-harness.pages.dev`, verify same-origin `POST /api/auth/challenge` returns **200**, foreign `Origin` returns **403**, missing `Origin` returns **403**, and `GET /api/projects/harness` signed out returns **401**.
2. Signed out at `/preview`: centered Harness mark, heading, description and light Google button only (no "Sign-in is not configured" or "The request did not come from this site").
3. HTML `Referrer-Policy` header and `meta[name=referrer]` on `/preview` and `/preview/tasks` equal `strict-origin-when-cross-origin`. API responses and redirects retain `no-referrer`.
4. Signed in (Step 2 sample deploy): `HubPagesShell` persists across sidebar clicks (no reload), `/preview/needs-you` shows sample questions with the `Sample data` pill and 0 relay requests, submitting in sample mode shows `"Sample mode: nothing was sent."` with 0 writes, and phone `Submit answer` scrolls clear of the floating chat button.
5. Signed in (after Step 4 live deploy — do NOT record or photograph any real content): open `https://hub-fmpprv.dafuga-harness.pages.dev/preview/needs-you` and confirm list is visible, no `Sample data` pill, question count is plausible, no personal items appear, and other pages show `"Not connected here yet"`.
6. Report preview ID and verification results to `hkcgxz` and `9b29r4`.

## Rollback

Do **NOT** delete the deployment (deleting leaves the `hub-fmpprv` alias at 404), and do **NOT** roll back to `v7`, `v8`, or `v9` (they lacked the staging origin override). Roll back by redeploying the previous good artifact **`v13-rc3`**:

```sh
cd /Users/danielfugere/projects/harness-hub-preview &&
echo 'b73ea4b7da683c15139711a8bf8a2e74827a71fdc2dae8ac6760a8ab0b170df8  preview-artifacts/v13-rc3/build.tgz' | shasum -a 256 -c - &&
./node_modules/.bin/wrangler pages deploy preview-artifacts/v13-rc3/cloudflare --project-name dafuga-harness --branch hub-fmpprv --commit-hash a518ac276e3ac266fa7d736cf7910b67680de6cc --commit-message "Rollback hub-fmpprv to Hub v13-rc3" --commit-dirty=true
```
Verify the alias serves `v13-rc3` again (same-origin `POST /api/auth/challenge` = 200) and production `09c83f2c` is unchanged.
