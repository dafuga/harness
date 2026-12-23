# Harness Hub

Hosted collaboration for Harness projects. People sign in with Google and see projects they own alongside projects they have joined. Owners can invite readers, commenters or writers. Writers may request agent changes from Web, Electron or iOS; comments remain human discussion. Each client uses the same server-side membership checks.

## Local development

From the repository root run `bun install --backend=copyfile`, then `bun run --cwd packages/hub dev` (127.0.0.1:5798). The existing embedded `/harness` and desktop preview ports stay separate.

The checked-in Wrangler names and zero database id are local placeholders, not registered cloud resources. Authentication remains disabled without dedicated provider settings and the auth database. Synthetic tests do not need provider credentials.

## Provider setup

Create a dedicated Google web client for this product/environment. Register the exact hosted origin in Google Identity Services. Create a dedicated GitHub App with read contents for connected source repositories and write contents for one private collaboration repository; its callback is `{origin}/api/github/callback`. Owners prove GitHub admin access before connecting a source repository. Invited Google users need no GitHub login.

Set project-owned secrets through the host secret store: `HARNESS_GOOGLE_CLIENT_ID`, `HARNESS_SESSION_SECRET`, `HARNESS_GITHUB_APP_ID`, `HARNESS_GITHUB_PRIVATE_KEY`, `HARNESS_GITHUB_CLIENT_ID`, `HARNESS_GITHUB_CLIENT_SECRET`. Set `HARNESS_PUBLIC_ORIGIN`, `HARNESS_ENVIRONMENT`, and the collaboration repository owner/name/id/installation id. Never put reusable credentials in URLs or tracked files.

The example `.env.example` lists settings without credentials. Gmail and Workspace accounts can sign in directly. Other Google accounts first prove their current mailbox with a single-use code; configure dedicated Resend `HARNESS_EMAIL_API_KEY` and `HARNESS_EMAIL_FROM` to deliver it. Codes expire after ten minutes and are entered on the sign-in page. Pending identities cannot open projects or approve desktop access. Invitations still use separately copied links and codes; creating one sends no email.

Bind D1 as `DB` for ephemeral sessions/challenges/native handoffs and R2 as `CACHE` for rebuildable projections. Apply every SQL file in `db/migrations` through the target environment's normal migration command. Before publication replace local resource placeholders and origin/environment with verified dedicated resources; production publication requires explicit approval.

GitHub stores source, contracts, designs, notes/evidence and the private collaboration records. The `harness-collaboration` branch bootstraps a records-only root commit on the first authorized project creation. Membership and invitation codes never enter public source repositories. Codes are hashed, email-bound, expiring and single-use; links contain only a nonsecret invitation id. The UI copies a link and code separately and does not send email.

## Paths

- `/`: the public homepage for everyone (what Harness is, the Mac download once published, Log in / Your projects).
- `/projects`: Google sign-in and the authorized project list.
- `/projects/{projectId}/harness/branch/{encodedBranch}/{pages|components|functions|configs|services}`.
- The same branch path with `/commit/{fullCommit}` before the category.
- Append `/{entityId}`, `/{entityId}/history`, or `/{entityId}/details` for an entity; source remains inside Details.
- `/invite/{projectId}/{invitationId}`: Google sign-in and invitation-code acceptance.
- `/projects/{projectId}/members`: membership and invitations.
- `/native/{handoffId}`: approve a one-time device session; no reusable credential in the URL.

Google sessions identify people by verified issuer/sub. GitHub authorization, membership and media access are checked server-side. Caches bind principal, project, repository, requested ref, source commit/tree, notes/evidence revisions and artifact hashes; corrupt data is discarded. Cache deletion never deletes GitHub records or local pending drafts.

R2 stores disposable source/media bytes and rendered snapshot/entity/history projections. Current GitHub heads and membership are read before a cached projection is used; comments are refreshed independently. Electron keeps its own disk cache, shows its saved timestamp while offline and disables shared mutations. Denied access purges protected cached views. An unavailable cache can be rebuilt from GitHub.

## Electron connection

Launch the Electron workspace with the exact trusted `HARNESS_HUB_ORIGIN`. Connect prompts a browser sign-in and one-time code approval. PKCE verifier and bearer session stay in the main process; the session is encrypted using Electron safeStorage. Owned and accepted-invitation projects use the same Google account across devices. Readers can browse, commenters can discuss, and writers can request agent work where the project capabilities allow it. The server checks those rights on every operation; a completed chat run is not a verification result.

## iOS account connection

Set the public `HARNESS_HUB_ORIGIN` build setting to the same exact HTTPS Hub origin used by Web and Electron. The app keeps its bundled renderer and opens the hosted Google approval page in Safari. Its account credential stays in a separate device-only Keychain namespace, outside the JavaScript bridge. No Google client secret belongs in the mobile build. An unset or invalid origin disables the account lane; it does not enable arbitrary host selection.

A phone can open owned or joined hosted projects without a paired Mac. A paired Mac may additionally provide explicitly granted local projects. Removing a pairing leaves the independently authorized Google account intact. Temporary Hub outages do not authorize writes; the iOS hosted lane does not promise a persistent offline project cache.

## Remote hosts

Google sign-in in the Mac app registers it under its verified Hub account with `POST /api/remote/hosts`. The website’s Devices page and signed-in iPhone list that account’s linked Macs with `GET /api/remote/hosts?linked=1`. They can open a read-only encrypted connection to an online Mac without a QR code or approval prompt. The browser opens a same-origin WebSocket authenticated by its Hub session. The Hub derives the owner from the verified session on every management call and forwards requests to the relay through its private `REMOTE_HOSTS` binding. With that binding or `HARNESS_RELAY_ORIGIN` absent, remote access returns `503 remote-disabled`. An owner can unlink the Mac or revoke a connected device in settings. For a release, qualify the Hub and relay together before shipping Mac or iPhone builds that depend on them.

## Post-release gate

Record the deployed revision and installed versions in the same release Tracker item. Keep
the item open until both applicable checks below pass on that release.

1. For changes to Home counts or their data sources, [verify Hub Home live counts](#verify-hub-home-live-counts).
2. After every Hub, Mac or iPhone release, run the Needs you answer canary from the repository
   root on the computer with automation Chrome. Set `RELEASE_ITEM_ID` to the release's Tracker
   ID. Record the Hub web, Mac app and iPhone results and cleanup on that item.

   ```sh
   bun scripts/needs-you-canary.ts --release "$RELEASE_ITEM_ID" --tap mac,iphone
   ```

   Follow the [Needs-you release canary](../../specification/features/planned/needs-you-release-canary.md).

### Verify Hub Home live counts

Run this check after the deployed release has settled. It applies to changes in Home counts or
their data sources, including Hub, the Mac publisher, relay and Tracker. Open the release URL
in the existing signed-in browser session for the intended account. Verify the deployed revision
and identify its online linked Macs on `/devices`. Include a synced Mac when its runs are part of that account's Home
feed. Use the exact Tracker node names and a Tracker host whose loopback service has current run
and item data for every Mac in scope.

From the repository root, pass the observed node names in place of the example names:

```sh
bun packages/hub/scripts/verify-home-release.ts primary-mac second-mac
```

When prompted, reload signed-in `/`, wait for the Agents card to settle, then enter its summary
line (for example, `1 working (6 sessions) · 0 idle or offline`). The number in parentheses counts
sessions, including sub-agent sessions. The first number counts the agents grouping those sessions.

The command reads Tracker before and after the browser observation. It counts live runs on the
specified Macs once per node and run ID, using the same item visibility rules as Home. It exits
successfully only for a stable, nonempty run sample with matching session totals and at least one
working agent. If the live run set changes, repeat the check. A missing session summary, an
unavailable or empty Tracker sample, a zero working count or a count mismatch leaves the release
check open.

Record the deployed URL, revision, deployment ID, command result (including the sample timestamps
and per-Mac counts) and the observed Agents summary in the release's Tracker note. Preserve any
inspected image evidence privately. Use the real
signed-in Home and live Tracker for this gate. Health probes, fixture runs and screenshots of
injected data can support verification of other release requirements.

## Validation

Run `harness test units` on the committed branch to test changes since its last passing commit. Run `harness test units --full` for all units. Record the pinned result on the tracker item. Security tests use generated keys and synthetic provider/HTTP fixtures, without live credentials or invitations. Browser/native screenshots are external evidence and are not committed. Live provider registration and authorized hosted publication are separate acceptance layers.

Run `harness test HubPages` after building the batch to check the page plans, rendered states, permissions, server output, local D1 and embedded previews. Define state assertions in `designs/built-states.json` and browser interactions in `designs/hub-checks.json`. The [engine guide](../engine/README.md) lists the plan and build commands.

The Hub package command `bun run --cwd packages/hub test:unit` uses the TestFactory registry. Append `--list` to inspect the selection, or pass exact paths relative to the package such as `test/routes/hub-home.test.ts`. Unregistered paths are rejected. Use a clean commit for verification.

The browser suite (`bun run --cwd packages/hub test:e2e`) starts its own preview on a free loopback port and refuses a server that is already there; it never uses the development server on 5798. `HARNESS_HUB_TEST_PORT=<port>` names a specific port from 1024 to 65535.

### Monitor live Home

Run `bun scripts/hub-home-monitor.ts <Tracker item ID>` every two minutes on the
primary Mac with the signed-in Automation Chrome on loopback. Keep the monitor
on the production Hub origin. It opens a windowless hidden CDP target
(`Target.createTarget` with `hidden: true`) so no visible browser window appears,
checks Home's linked-computer notice, and closes its own target after each check.
Two minutes of consecutive stale readings trigger one Tracker alert to Chief of
Staff. A signed-out profile is treated as its own `signed-out` state: it alerts
once with the sign-in fix and backs off checks exponentially until the profile
signs back in. The monitor logs every reading and sends a separate alert after
three consecutive unverified readings. A healthy read clears the alert and
backoff state for the next incident.

The primary Mac's `local.harness.hub-home-monitor` LaunchAgent runs a bundle
built from the verified revision. Build updates with
`bun build scripts/hub-home-monitor.ts --target=bun --outfile <monitor-path>`.
Replace the bundle atomically and reload that agent. To stop monitoring, boot
out the LaunchAgent. Its state is in
`~/.local/state/harness/hub-home-monitor.json` and contains only the observed
condition, alert timing, backoff window, and unverified reading count.

### Speech-to-text and mock mode

Harness replaces OS dictation across web, Mac, and iPhone with Hub-mediated
`POST /api/speech` transcription capped in D1 (`0010-speech-usage.sql`) at
**5 minutes (300 seconds) per UTC day per actor**
(`HARNESS_SPEECH_DAILY_LIMIT_SECONDS`).

- **Engines** (see [cheap-speech-to-text.md](specification/features/planned/cheap-speech-to-text.md)):
  - **Soniox** (`HARNESS_SPEECH_PROVIDER=soniox`, `HARNESS_SPEECH_SONIOX_API_KEY`,
    `stt-async-v6`, ~$0.10/hr): primary engine with native EN/FR/ES code-switching.
  - **Groq** (`HARNESS_SPEECH_PROVIDER=groq`, `HARNESS_SPEECH_GROQ_API_KEY`,
    `whisper-large-v3-turbo`, ~$0.04/hr): ultra-cheap clip alternative.
  - **OpenAI** (`HARNESS_SPEECH_PROVIDER=openai`, `HARNESS_SPEECH_OPENAI_API_KEY`,
    `gpt-4o-mini-transcribe`): backward-compatible option.
- **Mock mode**: set `HARNESS_SPEECH_MOCK=1` in `local` or `staging` to use the
  deterministic, network-free `MockSpeechProvider` (`default`, `en`, `fr`, `es`,
  `mixed`, `empty`, `rate-limited`, `unavailable`, and `timeout` fixtures; logs
  `[speech][MOCK]` and returns `mock: true` so the UI shows a `MOCK` badge).
- **Production guard**: when `HARNESS_ENVIRONMENT=production`, setting
  `HARNESS_SPEECH_MOCK=1` fails closed (`500 speech-mock-forbidden`).
- **Fixture refresh**: update `mockSpeechProvider.ts` and `speech.test.ts`
  whenever Soniox, Groq, or OpenAI transcription contracts change.
