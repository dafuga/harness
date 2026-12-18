---
status: planned
shippedIn: null
unitIds:
  - command.execution-runtimes-container-browser
  - adapter.execution-runtimes-container-browser
  - adapter.execution-runtimes-container-cdp
  - service.execution-runtimes-container-viewer-gate
owner: null
reviewedAt: null
---

# Container browser

`harness container-browser` runs a full, headed Chromium on a virtual display in
a local Linux container, for sites that refuse headless browsers. Nothing is shown
on the Mac's screen. Each profile keeps its own sign-in in a Docker volume.

## Not a disguise

The browser is stock Debian Chromium. Harness sets no user agent, patches no
`navigator` property, adds no stealth extension and solves no captcha. The reader
uses a private DevTools pipe. The viewer uses that same pipe for navigation,
and the adapter asks Chromium to shut down with `Browser.close`. A site's
"verify it is you" step is a question for the owner, never something to work
around. A site's own rules on automated access still apply.

## Confinement

- A dedicated Colima VM, `harness-browser`: 2 CPUs, 4 GB, 20 GB disk, no mounts
  of the Mac, and the active Docker context and SSH config are left alone.
- The container has no capabilities, `no-new-privileges`, the Chromium sandbox
  seccomp profile from `deploy/vault`, 3 GB of memory and **no published port**.
- VNC and DevTools listen on the container's own loopback. The host reaches them
  only through `docker exec` pipes, so DevTools has no network address at all.

## Viewer

`container-browser viewer` is the only listener. It binds `127.0.0.1`. Where a
Mac runs Tailscale in userspace mode, the tailnet forwards to loopback, so the
owner's tailnet devices can open it with no Tailscale or SSH change; the local
network and the internet cannot. Traffic between devices is encrypted by the
tailnet; the page itself is HTTP.

An unapproved device sees only a six digit pairing code. Running
`container-browser approve <code>` on the host admits the one browser showing it.
The code is not a secret, so it can travel through a chat or the tracker. Only
cookie hashes are stored, in an owner-only file. `revoke` removes every device and
drops connected ones within five seconds. Requests with another Host name, and
screen sockets from another origin, are refused. Anything able to run commands as
the host user can already reach the container, so approval is not a boundary
against that user.

The paired viewer shows Back, Forward, Reload, Home, and a URL field above
the remote screen. Commands apply to the focused Chromium page, including
popups. Home opens a blank page. The URL field accepts HTTP and HTTPS addresses
and starts empty so the viewer chrome never copies an address from a remote tab.
Navigation accepts same-origin POSTs with live device approval.

For use outside the private network, a Cloudflare Tunnel on the browser's Mac
forwards to loopback. Its exact hostname is protected by an Access application
that admits only Daniel's configured identity. The viewer verifies the issuer,
audience, identity and expiry before issuing a device code, serving the viewer,
or opening a screen socket. Device approvals and Access sessions expire in
15 minutes in this mode. The screen socket closes when either expires.

## Hub handoff

Include `https://browser-viewer.novaylo.com/` as a separate word in the
question of an open, visible Needs You ask. Keep the trailing slash. The Mac
publishes the question through the linked open asks read. Hub recognizes the
exact address in the question and offers **Continue to browser viewer** in
the detail dialog. A different host, HTTP, a path, query or fragment does
not enable that action. Never include session data or unlock material in an ask.

The viewer opens in a separate top-level tab for Cloudflare authentication.
Opening it or answering the ask grants no profile access. Each start still
requires fresh approval through the phone listener. Closing the dialog leaves
the browser running. Use the agent socket's `POST /close` to save and lock it.

## Commands

```sh
harness container-browser setup --profile x --disk-image <colima image>
harness container-browser viewer --profile x --host <tailnet name> --host <tailnet ip>
harness container-browser open https://x.com/i/flow/login --profile x
harness container-browser approve <code> --profile x
harness container-browser status|down|revoke --profile x
```

`setup` caps its package download (`--download-kbps`). `down` asks the browser
to quit, which saves its cookies at once, then removes the container and keeps
the saved profile. A stop without that (for example a restart of the Mac) keeps
every cookie older than the browser's periodic save, about 30 seconds.

The screen is portrait (600×1100), so a sign-in can be finished from a phone.

### MB2 Cloudflare route

- Create the self-hosted Access application before publishing DNS. Attach one
  Allow policy matching Daniel's exact email and set both session limits to
  15 minutes. Pin the application's audience and team in both the gate and
  the Tunnel ingress.
- Run the dedicated connector on MB2. Match only the viewer hostname, set
  `httpHostHeader` to that hostname, forward to `http://127.0.0.1:6080`, and
  require Access. The final ingress rule returns 404. Keep the tunnel
  credential in an owner-only file created on MB2.
- Start the viewer on MB2 with `--profile x --access-host browser-viewer.novaylo.com`
  and its `--access-team`, `--access-audience`, and `--access-email` flags. Pass
  the canonical `https://browser-viewer.novaylo.com/` address as a standalone
  token in the open Tracker ask that needs a browser.
- Run `container-browser approve <code> --profile x --directory ~/.harness/container-browser/x/cloudflare`
  on MB2 to admit the remote device. Use the same directory with `revoke` to
  end remote control without clearing the private viewer's paired devices.
- Verify an unsigned browser reaches Access and a signed-in, unpaired device
  reaches the pairing page. Verify navigation after approval from a separate
  computer before retiring the temporary SSH forward. The Chromium container
  and its profile stay in service when the viewer process is replaced.
- To roll back, remove the dedicated DNS record and stop the MB2 tunnel agent.
  Restore the prior MB2 viewer LaunchAgent and keep or restore the temporary
  forward. Roll the Hub site's deployment back through its own release path.

## Private entry

Tracker `9z0dtppezb` covers private entry on MB2 and the primary Mac. The same
entry flow is intended for Azure (`ybp5be`) and later sign-ups. It requires
isolation before use with real cards, passwords or identity documents.

- **Default entry.** The agent requests an approved card or password field.
  Harness on iPhone or Mac shows the website and action in its Credential Vault
  form. A reviewed form can bind several ordered fields such as payment details
  and seal the complete input together. Daniel confirms on the device with
  biometrics. Reuse the Vault’s enrolled
  device proof and sealed delivery. Bind the approval to the executor, request,
  tab, exact origin, reviewed field and action, and an expiry. A script in the
  executor fills and submits. Daniel can opt in to saving supported values in
  the Vault. Without that choice, the payload is transient. Hub web is later.
- **Optional viewer.** The Tracker ask links to the viewer without a credential
  in the URL. Only the paired viewer can see or type into the private form over
  a verified encrypted connection. Its Done action is authenticated and bound
  to that request. The agent has no Done action.
- **Isolation.** The executor owns the browser, VM, volumes, gate and private
  endpoints. Agent processes run as an unprivileged OS user without access to
  the executor account or a way to invoke sudo as that account. The primary Mac
  needs a protected browser, since its existing loopback debugging port is
  visible to local agents. The MB2 X profile and viewer require their own
  coordinated cutover after the current X sign-in work.
- **Handoff.** Acquire the private window before accepting input and revoke
  existing agent connections and in-flight reads before it starts. Deny
  screenshots, DOM, accessibility, DevTools, recording and logs during it.
  Done or successful script submission permits resumption only after the
  executor closes the form tab and verifies an approved result page. Cancel,
  expiry, crash or failed cleanup keeps agent access closed until disposal.
  The agent receives only a status receipt.
- **Browser storage.** Use a fresh protected profile. The Chromium image
  installs mandatory password saving and autofill restrictions for contact,
  payment, and identity data. Verify the effective policies in each installed
  browser before enabling private entry.

Executor source now provides admission, read draining, a Unix agent API and
scoped Vault delivery. The protected browser, paired-viewer transport and
native app clients require integration and installed acceptance. The
[two-Mac cutover runbook](../../../deploy/container-browser/private-entry-cutover.md)
defines the identity, qualification and rollback checks.

### Acceptance for private entry

Use synthetic values. On each Mac run the probes under the real agent UID
before, during and after entry. Prove already-open sessions cannot read, and
that Docker exec, VM sockets, volume reads, CDP and screen access are denied.
Check that a copied request identifier, a different viewer, an expired approval
and an agent caller cannot finish the window. Exercise cancellation, expiry
and executor restart. Confirm the form is gone before agent reads resume.
Inspect allowed output and persisted artifacts for synthetic values and private
URLs. Exercise the installed iPhone and Mac forms and the optional viewer on
Daniel's paired devices. Record the browser, app and host versions and the
effective saving policy per host.

## Google and Slack in a protected profile

The opt-in `protected-chrome` image target uses Google's ARM64 Chrome Stable.
It runs on the same virtual display with a dedicated `google-slack` volume.
Chrome starts without DevTools flags. Managed policy disables remote debugging,
browser-account sync, and credential and autofill saving. Google website sign-in
is still available. The existing X collector uses the default Chromium target.

Connect the Chrome target to the executor and paired phone viewer from
Tracker items `9z0dtp` and `qs1qgx` before using a real account. Keep the
engine socket, display, and profile under the executor identity. The legacy
viewer is unsuitable for sensitive entry because its host user can access
the display and Docker socket.

Keep the dedicated Colima disks on the executor Mac's FileVault-enabled Data
volume under the private executor home. Verify the actual disk paths and
FileVault state before enabling admission. Use a new empty volume. The protected target refuses legacy plaintext files.
Do not migrate an existing session. The volume holds an AES-256-GCM archive
bound to the container hostname. Keep the hostname stable across recreation.
Use the confined container arguments with `--read-only`,
`--tmpfs=/tmp:rw,nosuid,nodev,size=1g,mode=1777`, equal memory and memory-swap
limits and no automatic restart. Keep the only persistent mount at `/profile`.

Pin the enrolled approver's public P-256 point (uncompressed, unpadded base64url)
as `PROFILE_APPROVER`, its device ID as `PROFILE_DEVICE` and the enrolled origin
as `PROFILE_BROKER` in executor-controlled container configuration. The broker does
this itself. Set `protectedBrowser` in the reviewed driver (profile, image, engine
socket, Docker config, seccomp file and broker origin). Harness then starts the
container with the fixed confinement, carries each paired challenge, offer and submit
to it on private pipes, and signs its offer with the executor key the iPhone pins.
It signs only an offer for exactly this profile. Forged and repeated requests stop at
the broker, because the container ends the attempt on the first bad one. Never expose
the Docker socket to the phone or agents. `protected-chrome-executor.py phone-relay`
remains for a manual check.

The agent socket gains `POST /open` (202 once the phone has been asked),
`POST /close` (reports whether the state was saved) and a `profile` field in
`GET /status`. Reads and private entry answer 409 while the profile is locked. Every
open needs a new approval. **Refuse** on the iPhone sends a signed refusal naming that
one request. The broker ends it at once and shares nothing. Close sends nothing, so
the request stays until it expires. The broker locks a leftover browser when it starts, and
saves and locks an open one when it stops.

The unlock socket closes after one submission.
A missing response expires after 60 seconds. A refusal or invalid submission ends
the attempt before the display starts.

Require Face ID for every unlock. Match action `unlock-profile`, field `profile-key`,
origin `https://profile.harness.invalid`, executor and tab ID equal to the pinned
hostname, and the lowercase SHA-256 digest of `unlock-profile/v1/<hostname>`.
The phone seals a dedicated device-only random 32-byte key as an unpadded
base64url string to the fresh runner using the single-field private entry protocol.
Never substitute a login password. Native integration and pairing remain separate
prerequisites for activation.

The running home and caches live on tmpfs. A graceful stop writes a fresh nonce
and atomically replaces the authenticated archive after Chrome exits. A crash
discards unsaved changes with the container's tmpfs. A failed save, including a
snapshot over 256 MiB, leaves the previous snapshot intact. Check the container
exit code before removing it. Loss of the phone key requires fresh enrollment.

The private executor uses the `harness-google-chrome` Colima profile with VZ,
no host mounts, and no shared Docker context. Name the container
`harness-browser-google-slack` and its volume `harness-browser-google-slack-profile`.
`python3 protected-chrome-executor.py verify-storage` validates the actual VZ disk files
and owner-only home and socket. This runs under `harness-browser-executor`.

For initial sign-in and reauthentication, the executor drains agent work
before opening the private viewer and requires Daniel's paired device.
Daniel signs in to the Google website and completes any Google challenge on
that device. After Done, the executor revokes viewer input, closes the
sensitive view and verifies the result before admitting reviewed screen
actions in the virtual display. If Google asks for reauthentication during
Slack's Sign in with Google, return to private takeover. Preserve the dedicated
volume through restarts. A rollback stops the separate Chrome container and
revokes its viewer session while retaining the volume.

The Google session check runs in the executor with other browser work and
viewer input excluded. It opens the Google Account security page in a separate
Chrome window in the same profile and reads only the destination via Linux
accessibility. It closes the window before returning `ready`, `reauth-required`,
or `unknown`. No account contents, cookies, full URLs, or WebDriver or DevTools
traffic are part of the check. An unrecognized page or unavailable network is
`unknown` and holds admission until a safe result is verified.

Run `python3 protected-chrome-executor.py health` inside the executor's exclusive
reviewed operation after private input is closed. Also run it before queued
Google-dependent work to detect an expired session. Route verified outcomes to
`python3 protected-chrome-executor.py report STATUS TRACKER_EXECUTABLE TRACKER_ITEM`
using the installed Tracker binary and the operator-selected monitoring item.
The reporter alerts Chief of Staff once after an observed healthy session
expires. It retries delivery on failure and waits for a new healthy session
before alerting again. The executor should leave work paused until the private
viewer completes reauthentication and the check returns `ready`.

For acceptance, confirm the actual Google sign-in succeeds through the phone
viewer, then use Slack's Sign in with Google in the same virtual desktop.
Check that the intended Slack workspace opens through the admitted executor
path, including after the container is recreated with its existing volume.
Record sanitized outcomes without capturing either sign-in page.

## Proof

Set `HARNESS_TEST_PRIVATE_BROWSER_SOCKET` to the isolated engine socket, then run
`HARNESS_TEST_CONTAINER_BROWSER=1 bunx vitest run test/container-browser.e2e.test.ts`.
This runs a throwaway profile in a real container: no published port, a VNC greeting
over the pipe, and the page scripts reading a fixture over DevTools.
It also checks the active saving policies and the paired viewer’s navigation on a focused popup.

For the Chrome smoke test, use a disposable ARM64 Docker engine on MB2.
Build `deploy/container-browser` with
`--target protected-chrome --tag harness-protected-chrome:test`, then set
`HARNESS_TEST_PROTECTED_CHROME_SOCKET` to that engine's Unix socket and run
`bunx vitest run test/container-browser.e2e.test.ts`. The test disables
networking and checks the virtual screen and absence of a debug listener. An
in-container HTTP fixture verifies a website session is retained after container
recreation and distinguishes an expired session from a network failure.
The synthetic phone signs a fresh unlock on each start. The test also kills
and restarts the container and checks that an unsaved marker disappeared.
The offline unit fixture needs Python 3.11+ with cryptography and tar data filters.

On harbor-mbp-2, point `HARNESS_TEST_PRIVATE_BROWSER_SOCKET` at an idle,
separate Docker engine capped at two CPUs and four GiB, with the reviewed
Chromium image already available. Then run:

```sh
HARNESS_TEST_CONTAINER_BROWSER=1 bunx vitest run --maxWorkers=1 test/container-private-browser.e2e.test.ts
```

The fixture rejects the legacy browser engine. It verifies that ordinary reads
cannot see form values and resume only after the tab is disposed and a separate
result page is checked.
