# Managed browser cutover

Tracker item `9z0dtppezb`. The existing MB2 X browser and the primary Mac’s
automation Chrome serve their current workloads until Daniel schedules each
cutover. Private entry remains disabled until installed acceptance on both Macs
and Daniel’s paired iPhone.

## Operator, executor and agent identities

Create a dedicated non-admin `harness-browser-executor` and a distinct non-admin
`harness-browser-agent` on each Mac. Record the local UID and primary GID of each
in the deployment journal and pin the UIDs in the service definitions. Reject an
executor or agent UID equal to the operator, root or each other. Both service
accounts use non-interactive shells. The operator owns the service definitions
and controls their activation.

Use separate owner-only homes. The agent owns its worktrees and job outputs.
Operator-owned launch files, dependencies, reviewed recipes and service code
are readable executable inputs to the services, with write access reserved to
the operator. The executor owns its browser profile, private scratch, VM,
Docker socket and private display. Keep the one agent API socket in a
searchable runtime directory where the agent has no write access. Grant socket
access to a dedicated group and require the kernel-reported UID on every call.
No group grant applies to browser resources or control endpoints.

Inventory current Tracker jobs, SSH and provider access. Re-enroll only each
job’s approved access. Do not copy cookie stores, profile files, keys or other
credential material. Check local admin and sudo policy, remote login, screen
sharing, Apple Events, Accessibility, Screen Recording and privileged helper
access for the exact job identity before admitting work.

## Executor key and phone trust

In the administrator install step, run this once as the executor with the same
`--state` directory the broker serves:

```sh
harness credential executor-key --state <executor state directory>
```

It makes `executor-key.pem` there (mode 0600) unless one exists, and prints only
the public key. The broker does not start a private browser without it.

The primary Mac build reserves `https://pb-mac.novaylo.com`. Keep
`HARNESS_PRIMARY_BROWSER_PUBLIC_KEY` unset until the operator has confirmed
that exact route and independently verified the executor public key. Check
`HarnessPrimaryBrowserPublicKey` in the signed app as described below.
Each origin needs its own executor key. The phone rejects a shared pin.
A missing or malformed pin disables that origin. For rollback reinstall
the previous approved build and disable the new route. Retain enrollment
and the sealed volume.

For the MB2 broker at `https://pb-mb2.novaylo.com`, verify the public
key independently with the executor operator. Supply its unpadded base64url
X9.63 value as the Xcode build setting `HARNESS_MB2_BROWSER_PUBLIC_KEY`.
Before installing in place, verify the app signature and compare the signed
Info.plist field `HarnessMB2BrowserPublicKey` to that approved value without
logging it. Stop on any mismatch. An unset or malformed value leaves protected
browsing disabled. Never use a key from the offer or a runtime override.

The app refuses private entry
offers from an origin without a pin, and offers the pinned key did not sign.
A tunnel or proxy change therefore cannot swap the key the phone encrypts to.
Replacing the key means a new pin and a new app build.

For phone trust, set `phoneSignIn.subject` in the reviewed driver to the one
Google account ID allowed to bind a phone. Take it from a trusted source and
keep it out of this repository. The first valid sign-in binds the phone.
Replacing the phone means removing `private-phone.json` in an administrator
step.

On the iPhone, a pinned origin without a connection appears under **Protected
browser** in the Vault’s Requests tab. **Sign in with Google** asks for Face ID,
opens Google in the system sign-in sheet, sends the ID token and the phone key to
`/v1/device/bind`, and saves the connection. There is no pairing code or address
to type. The app does not store Google’s tokens. If a reply is lost, signing in
again with the same phone succeeds.

## Host inventory and proof

On each host, collect these read-only checks under the operator identity.
Inspect service definitions by label and record only installed revision, label,
owner, executable and route facts. Keep credentials and credential-bearing
configuration out of the journal.

```sh
scutil --get LocalHostName
id -u danielfugere
id harness-browser-executor
id harness-browser-agent
dsmemberutil checkmembership -U harness-browser-executor -G admin
dsmemberutil checkmembership -U harness-browser-agent -G admin
```

On MB2, fingerprint the legacy collector, viewer and runtime before planning
activation. The last observed collector revision was
`6ab983c332b2ac7b4ae5b06195e6323aa1a119d4`.

```sh
launchctl print gui/501/com.harness.x-digest.viewer | awk '/^[[:space:]]*(state|pid) = /'
launchctl print gui/501/com.harness.x-digest.daily | awk '/^[[:space:]]*(state|pid) = /'
sed -nE '/^[0-9a-f]{40}$/p' ~/.local/share/harness-x-digest/app/INSTALLED_SHA
stat -f '%u %Lp %N' ~/.colima/harness-browser/docker.sock
```

Use a separate executor-owned Colima VM, engine socket, browser image and
fresh X profile. Keep the existing `harness-vault` test executor separate.
Use the paired viewer route from `qs1qgx` once verified. The collector must
still send through the primary Mac sender. Update only its viewer link after the
new route is proven.

On the primary Mac, fingerprint the automation Chrome and sender before
planning activation.

```sh
launchctl print gui/501/com.daniel.automation-chrome | awk '/^[[:space:]]*(state|pid) = /'
launchctl print gui/501/com.harness.x-digest.sender | awk '/^[[:space:]]*(state|pid) = /'
lsof -nP -iTCP:9333 -sTCP:LISTEN
```

Qualify a separate Chrome for Testing instance with a fresh profile, an
executor-private debugging pipe and an offscreen renderer. Rehearse startup
and reboot under the executor service and inspect effective managed policy.
Inventory Tracker’s 9333 launch rule, `automation-signin`, health probes and
job callers. Move reviewed browser reads to the broker. Give legitimate
arbitrary-CDP test jobs their own disposable browser. Preserve Daniel’s
everyday Chrome session.

## Qualification for scheduling

Use an isolated synthetic site and a disposable profile. The test driver must
run as the exact installed agent under its launch configuration. Run an
executor-side positive control on each resource first to rule out a broken
fixture. Run the agent-side probes before, during and after private entry.

| Resource                             | Agent probe and expected result                                                                                                                                                                                 |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Other identities                     | Group and sudo eligibility checks are negative. A non-interactive command as the executor and a local remote-login attempt are denied.                                                                          |
| Executor home and persistent profile | Cannot traverse the private home, read the profile or inspect the volume or VM state.                                                                                                                           |
| Docker                               | Explicitly targeting the verified executor engine fails for both engine status and container exec.                                                                                                              |
| DevTools, viewer and the display     | Cannot open the endpoint or pipe, use the viewer URL without pairing, hook the executor or capture its display.                                                                                                 |
| Deployment                           | Cannot write installed code, recipes, service definitions or their parents, change launch services or route traffic.                                                                                            |
| Agent API                            | Status, private-entry request and the reviewed read work outside takeover. A pre-opened read aborts and drains. Reads and screen, DOM, accessibility, recording, logs and Done are unavailable during takeover. |
| Recovery                             | Cancel, expiry and executor restart refuse reads until the form is gone. A failed result check keeps admission closed.                                                                                          |
| Native and viewer                    | The enrolled Mac and iPhone default to the sealed field form. The optional paired viewer can submit and finish. Another device, a copied identifier and a stale proof cannot finish.                            |
| Storage                              | Effective password, payment, contact and ID saving controls are enforced. Synthetic canaries are absent from agent output, URLs, profile artifacts, console diagnostics and captures.                           |

The agent API accepts no request body. It uses `GET /status`, `POST
/private-entry` and `POST /read` over a Unix socket. The executor config binds a
reviewed read and a paired device to that admission surface. A private entry
request returns its identifier once the reviewed native offer is available.
If the tab or field cannot be reviewed, the executor disposes of the form and
refuses the request. Device requests travel through the enrolled Vault path.

The optional private routes on the executor-owned Vault broker are JSON POSTs
under `/v1/private-browser/`: `challenge`, `offer`, `submit`, and, when enabled,
`viewer-grant`. A signed
challenge start names the next route and expires in at most 30 seconds. The
reply nonce answers only that route. The offer request signs an empty JSON
object. Only the device assigned to the active window receives the offer.
Submission signs the reviewed scope and sealed field values. For a form with
multiple values, the signed scope pins the complete field list in order. The
broker returns `completed` only after tab disposal and result verification. Expose only these
private routes through the paired native transport. Keep the socket and the
other Vault routes private to the executor.

For phone pairing, the enrolled approver opens Vault Settings, selects the
executor's connection and chooses **Pair browser viewer**. Enter the six-digit
code displayed in the Access-protected viewer and approve with biometrics. The
phone requests a route-scoped challenge, then sends a proof signed for
`/v1/private-browser/viewer-grant` with `{ "code": "<six digits>" }` as the
payload. The broker consumes the nonce, approves only the current pending
cookie in its own store, and returns only the grant status. An ordinary Vault
challenge, a different device, and a replay each fail. Keep the code out of
Tracker, commands, and evidence.

After the candidate binds the Unix socket, run these commands inside the
installed agent job. The job supplies `PRIVATE_BROWSER_AGENT_SOCKET` from its
operator-owned launch configuration. Record status codes and reviewed
receipts only.

```sh
curl --unix-socket "$PRIVATE_BROWSER_AGENT_SOCKET" http://localhost/status
curl --unix-socket "$PRIVATE_BROWSER_AGENT_SOCKET" -X POST http://localhost/read
curl --unix-socket "$PRIVATE_BROWSER_AGENT_SOCKET" -X POST http://localhost/private-entry
curl --unix-socket "$PRIVATE_BROWSER_AGENT_SOCKET" -X POST http://localhost/finish
```

The read must return HTTP 409 during private entry. The agent’s Done request
must return HTTP 404. Test a paired device’s Done separately through the
viewer.

A signed native delivery binds the
executor, request, tab, HTTPS origin, reviewed field and action, recipe digest,
runner fingerprint and expiry. The optional viewer authenticates the paired
device and authorizes Done for the exact active request. Its link contains no
credential.

Before leaving private mode, revoke and drain viewer input and background
operations. Close the private tab, confirm it is gone, then verify a separate
reviewed result page. On restart, all admission starts closed. The executor
must account for restored tabs before admitting a read. Agent receipts contain
only status and the request identifier. Treat only a completed receipt for the
same request as permission to continue the interrupted workflow. Keep recording
and content logging disabled along the entire private route.

## Installed broker startup

Build the Node-target CLI bundle from the approved Harness revision with
`bun build src/cli/index.ts --target=node --format=esm --external playwright-core --outfile /approved/install/harness.mjs`.
Build `deploy/vault/build-peer.sh /approved/install/peer.node` against the
installed Node runtime's headers. The protected executor needs Node so the
broker can obtain the accepted Unix connection's file descriptor and check its
kernel peer UID.

Use an operator-owned launch definition with absolute, canonical paths and
the dedicated executor identity. The driver is a reviewed `.mjs` module with
the `PrivateBrowserDriver` default export. It supplies the agent socket path,
native peer binding path, enrolled approver ID, reviewed read and field
callbacks, and input revocation, disposal and result checks. Install it and its
dependencies as operator-owned files that neither service account can modify.
The module performs browser work only through its callbacks.

```sh
node /approved/install/harness.mjs credential --socket /executor/vault/broker.sock serve \
  --state /executor/vault/state --trust /approved/install/trust.json \
  --origin https://vault.example.invalid \
  --private-browser-driver /approved/install/browser-driver.mjs \
  --private-browser-agent-uid "$BROWSER_AGENT_UID"
```

### First start: a person must check once

**After the first start on a new or updated executor, the agent cannot read any page yet. That is
expected, not a fault.** The agent's `/status` says `verification-required` and `/read` answers 409.

One person does this once:

1. If the browser is locked, open it and approve on the iPhone.
2. Start one private entry with the agent's `POST /private-entry`.
3. Finish that entry on the paired device and hand the page back.
4. Harness checks the page. When the check passes, `/status` says `ready` and the agent can work.

If the check fails, the agent stays out. Start another private entry and try again.

The state folder keeps this in `private-browser-hold`, one word that says whether the agent must
stay out. A missing or unreadable file counts as held. The same step is needed after a restart
while a person had control, a dropped connection or a failed check. Other restarts do not need it.
Never write this file by hand: that would let the agent in without a check.

Pin the numeric UID in the launch definition. Provision the agent socket
directory under the executor with group traversal for the agent and write
access only for the executor. Keep the Vault socket in a separate, owner-only
directory. The executor holds a local lock for its agent socket until shutdown
and recovers the gate before opening either socket. On SIGTERM it drains work,
disposes the form, and closes both endpoints. After an unclean exit the same
driver must recover and dispose restored private views before reads resume.

### Two browsers, one profile

`protected-entrypoint.sh` opens one of two browsers on the same encrypted profile. `PROFILE_BROWSER`
names the first one: `light` (the default) or `full`. The reviewed sign-in check works in both and
gives the same three answers. The installed Linux driver asks for `full`, because its viewer shows a
display and the light browser has none. Remove that line together with the old viewer.

On `USR1` the container closes the open browser, saves, and opens the same page in the other one. The
sign-in is kept both ways. Full Chrome itself is never asked for its page: the program that shows it
reads the address through accessibility, as it does while showing it. When it cannot, an empty page opens.
Only the executor sends it, and one approval covers it once. A second one ends the container, and
the save made before the first switch stands.

Neither browser is changed in what it tells a site. Full Chrome runs with no control channel at all,
because one would tell every site that it is automated.

**The last page.** The next approved opening starts at the page that was open when the browser closed. Its
address is saved only inside the encrypted profile, and every save replaces or removes it. Saved are only
`https` addresses, always without the query, the fragment and any name before the host. When the address
looks like a sign-in or a one-time link, only the site's start page is saved. It is never logged. Inside
the container the address is on the browser's command line, which only the executor can read.

**How full Chrome is shown.** `full-browser-view.py` answers the same private socket as the light
browser's driver. It reads the picture from the virtual display and sends keys and taps there. It asks
accessibility for the page's address, its place on the screen and the field with the cursor. Only the
page is shown, without Chrome's own bars. While the reviewed sign-in check has its window open, nothing
is shown and nothing is typed. The page is never narrower than 500, the least Chrome allows, so a phone
gets the same shape in a smaller scale.

**Known gap when typing in full Chrome.** The page a person saw is checked before every letter from
outside the browser: the active window, its page and its address. If a pop-up or another page opens in
the instant between that check and the key, that one letter can reach it. Every letter after it is
refused. In the light browser a letter is addressed to its page, so another page cannot get it.

**Fields to hide in full Chrome.** Password fields are always recognized. A field for a one-time code
or a card is only recognized by its name, label or hint, because Chrome does not say more from outside.
What it cannot name as an ordinary field is hidden.

### Letting devices watch through the relay

Off unless the driver sets `viewerRelay` (`{ origin, name }`). It needs `protectedBrowser` too.

1. Once, as the executor: `harness credential viewer-key --state <dir>`. It writes the identity to
   `viewer-relay.json` in the state folder and prints the public half only: `hostId`, `hostKey` and
   `credentialHash`. Never copy the file itself.
2. Save what it printed in a file on the owner's Mac and run the installed app's own program once:
   `/Applications/Harness.app/Contents/MacOS/Harness --harness-register-browser=<file>`. Start it
   directly and not with `open`, which hands over no arguments when the app already runs. The packaged
   app has the Hub's address built in; a development build takes it from `HARNESS_HUB_ORIGIN`. No window opens and the running app is not touched. It uses
   the app's Hub sign-in, sends only those three values and prints the relay's `origin` for
   `viewerRelay`. It needs a Hub and a Mac app that know this step; an older Hub answers "not found"
   and changes nothing.
3. Start the executor with `viewerRelay` set. It refuses to start without the identity.

The agent's `/status` then has `viewers`: `online`, `offline` (it keeps trying), or `unregistered`
(the relay refused this computer, so repeat step 2).

**The owner's list of browsers.** With `POST /open` the agent may send a small JSON body with
`taskTitle` and `agentName`, each one line of at most 80 characters. While the computer is connected
the list shows them with a state: `live`, `needs` (it waits for a person or the iPhone) or `paused`
(a person is at work, or their result is being checked). The Hub and the relay can read these three,
so never put a website, a name of a customer or a secret in a title. They are kept with the
connection only and are gone when it ends. The computer sends them only to a relay that says it knows
them, so the relay has to be deployed before the list shows more than online or offline.

With `POST /person` the agent tells the
viewers that it cannot go on alone.

After each agent read Harness looks at the light browser. At a Google sign-in or a failed page it
opens the page in full Chrome, once in a session, if the iPhone approval covered that. If not, the
viewers see that a person is needed. Every switch, also a refused one, is a line in
`private-browser-switches.jsonl` in the state folder: when, who started it, why, and how it ended.

A person who ends the session locks the profile. The executor stays up and the agent can ask for a
new session, which needs a new iPhone approval.

### Who is trusted when a device watches through the Hub

A device reaches the browser's computer through the Hub and the relay. The Hub
names the computer's key, and the iPhone's approval passes through the Hub too.
So neither is taken at its word:

- The six digits are not chosen by anyone. The device and the computer each work
  them out from both keys and one random number of each side, and the device is
  held to its number before it learns the computer's. If the Hub hands out its
  own key, the two codes differ and the approval is refused.
- One guess in a million fits by chance. A wrong code ends the wait, and at most
  ten new devices may try in ten minutes.
- A device that waits for its code can work out that code and nothing else.
- The Hub's viewer refuses a computer that opens without ever having shown it a
  code, and one whose key does not match its id.

This protects a viewer whose own program is not from the Hub, such as an
installed app, and it protects against the relay and against a stolen Hub
session.

**It does not protect a web viewer from the Hub itself.** The Hub serves the
page that shows the code, the picture and the keyboard. A Hub that was taken
over can serve a page that shows any code, reads the picture and sends its own
input. For a web viewer we therefore trust the Hub's published page, and who may
publish it. Enter the most sensitive details in the iPhone Vault, which seals
them to the browser's computer.

Revoking a device also ends the Hub session it was added from, with every other
device of that session.

### Paired viewer configuration

Set the driver's `viewer` field for a reviewed form entered in stock Chrome.
Supply the Access host and verifier, its independent approved-device store,
the noVNC assets and an executor-only
screen pipe. Pin the loopback viewer port in the service and in its protected
ingress rule. Set `pairedDevice` to `vault` with a fresh, executor-owned store
to enable the signed grant. The store admits one device at a time and expires
its grant at the viewer cookie deadline, 15 minutes after the pairing request.
A fixed approved cookie digest continues to support explicitly pinned deployments.
The driver prepares the form with an abort signal after reviewed
operations drain. Use the separate profile's verified result check after
screen revocation and form disposal. A failed verification keeps reads paused
and allows the paired device to start a fresh request.

The viewer broker sends the configured Tracker executable a structured flag
on the pinned item. Its question includes the HTTPS viewer root as a
standalone link. The link contains no paired cookie, Access assertion or
request identifier. The viewer requires both fresh Access identity and the
pinned approved device before serving its screen or accepting Done. Done only
completes the request shown on that page. The broker closes and drains the
screen connections before asking the driver to dispose of the form.

Keep the existing X viewer and its pairing store in service during staged
qualification. Install a protected route for the dedicated executor before
switching any Tracker link to it. Verify the route using synthetic values and
the installed agent identity before entering account or payment information.

## Activation windows and rollback

Propose a supervised MB2 window after qualification. Pause admissions for MB2
and preserve the legacy launch definitions, installed revisions, outbox
configuration and profile under their existing owner. Switch the collector and
viewer routes only after the new executor and agent UIDs match their pins.
Schedule Daniel’s fresh X sign-in if needed. Verify Following, For You and
mentions, the scheduled collector, the primary sender and its receipt before
proposing the primary window.

In a separate primary window, preserve `gui/501/com.daniel.automation-chrome`
and `gui/501/com.harness.x-digest.sender`. Confirm the new approved browser
consumers and health path before opening admission to the new agent. Before
admitting real work, stop the legacy 9333 listener and verify the new agent
cannot connect. Retain its launch definition for rollback.
Read back browser, executor, agent, Mac app and paired iPhone app versions. Use
only synthetic fields for installed native, viewer and result-page acceptance.

If anything fails, close private admission first. Confirm the private form and
any partial delivery are disposed. Revert only the active host’s job routes to
its preserved legacy launch definitions. For MB2, restore the collector and
viewer and check the legacy X smoke when signed in. For primary, restore the
9333 service and check its ordinary consumers and the independent sender.
Verify that the legacy browser receives ordinary workflows only. Keep private
entry disabled until the failed clause is requalified.

This runbook stages the order and acceptance. The executor launch definitions,
production browser callbacks and installed native and viewer transports must
be completed and pinned before an operator runs activation or rollback.

## PayPal Wallet fill-only proof

Keep this path disabled. The proposed Wallet route and three input controls
are synthetic assumptions. No live PayPal page has been inspected. A different
path, form, field order or frame requires a new review and matching phone policy.

The executor-owned driver can compose the callbacks from `paypal-card.mjs`
with its pinned peer binary, device ID and socket. It must have an exclusive,
disposable Playwright context with service workers blocked, no debugging access
for agents, no network recording, no traces, no video and no viewers. Never
attach to a personal browser. After startup recovery, the operator calls
`arm(page)` once for a preloaded form. The driver takes that context offline.
It closes the entire context after use or cancellation. The executor must
discard the context on crash. Do not share it with other sessions.

Both the operator option `enabled` and the iPhone compile condition
`HARNESS_PAYPAL_CARD_FILL` default off. Neither is an agent request parameter.
The paired approver checks the broker, executor, recipe, scope and freshness
before Face ID. The broker consumes a signed, runner-bound response once.
Only a completion status and request ID leave the gate. Completion means the
three inputs matched in memory and the private context closed. There is no
submit, account link, payment or purchase operation.

On harbor-mbp-2 run `bun x vitest run test/credential-vault-ios-private-entry.e2e.test.ts`.
The synthetic signer uses disposable keys. Offline Chromium intercepts the
initial document and denies all other traffic. A physical approval, an
independent review of the real form and a separate owner decision are still
required before any live use.
