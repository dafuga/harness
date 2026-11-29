# Computer sign-ins on Home

The Computers card shows provider sign-ins started on a fleet computer. Each entry names the provider and shows Waiting, Approved or Expired. A waiting entry offers a Log in link and, for device-code flows, displays the one-time user code. The computer's resource details remain a separate action.

## Tracker and provider contracts

A credential-safe producer on the originating computer registers the provider prompt through `tracker device-login register` over standard input. It receives an attempt ID and runs `tracker device-login verify <provider> <attempt>` in the original CLI profile once the provider login completes. Approval requires the local provider status command to confirm an authenticated session. A stale completion cannot update a replacement attempt.

Codex, GitHub and Google use fixed provider device pages and bounded user codes. npm uses the one-time browser URL issued by its CLI. Claude approval links use the official provider's authorization page. The originating runner must complete the provider exchange privately. Tracker never accepts a returned authorization code, a poll identifier, a token, a password or a PKCE verifier.

The local Tracker holds attempts in memory. The existing signed fleet exchange carries them to the hub and owner Macs. The encrypted linked Home read carries them to the signed-in web and iPhone renderers. Home caches and stored copies omit the prompt. Expiry removes approval data and the action, including on a Home page left open. After approval or expiry, the status remains visible briefly.

## Acceptance

- A pending sign-in appears only on its originating computer, including when that computer is offline.
- Device user codes and approval links are visible only while waiting. Clicking any link leaves the state Waiting until readback succeeds.
- A successful readback replaces the action with Approved. An expired or replaced attempt cannot be approved.
- Registry and fleet tests use deterministic inputs, exercise malformed payloads and validate node scoping. Browser verification uses the real web and native renderers with their test-only Home fixtures marked MOCK. Fixtures make zero paid/provider calls and remain in the test harness. Update fixtures with the relevant provider adapter when flows change.
- One real dcnuc3 approval check per provider runs through the released Home on web, Mac and iPhone after rollout, with no paid model requests. Each real approval and native install takes more than one minute and requires the operator or authorized device release path.

## Start from the computer row

Each computer lists its required provider CLIs. The initial inventory is Claude Code, Codex and GitHub CLI, with Google shown when configured for the target. Status comes from the target Tracker service's CLI profile. A missing binary and a failed or stale status probe are visible states. Last-known data must never make an offline computer appear able to start a sign-in.

The signed-in owner selects Log in from Hub web, Mac or iPhone. The owner-linked connection carries only the target and enumerated provider. Tracker delivers a short-lived request over the authenticated fleet link to that target only. The target starts a fixed, reviewed provider command under its managed user and profile. A repeated request must reuse the active attempt or expire without starting a second CLI. A spoke cannot start sign-in on another spoke. The target holds the approval material in memory and verifies completion in the same profile before reporting Signed in.

Codex and GitHub use their official device flows. The user may enter the short-lived user code on the official provider page. Claude Code needs a qualified Credential Vault flow that lets the phone authorize the target CLI without a terminal paste. Keep its start action disabled until the private browser and return path are reviewed. The exact Google flow depends on the configured CLI and must pass the same qualification before enabling its action. The native CLI keeps any persistent credential in its own store.

The provider process and status probe share a runner interface. Local unit tests and Hub/browser fixtures substitute deterministic success, timeout, malformed output and failed readback cases. Test wiring supplies the fake runner directly and cannot select it through production settings. Test artifacts show MOCK and make zero real provider or model calls. The team updating an adapter owns refreshing that adapter's fixture.

A real approval takes approximately 5–10 minutes per provider plus release and install time, with zero paid model requests. The release check requires explicit operator approval for the reviewed target/profile and uses Daniel's physical iPhone against the released Hub. On dcnuc3, start Claude Code and Codex from the computer row, follow the official approvals, and verify each same-profile CLI reports signed in. Record released web, Mac and iPhone versions, each provider's readback outcome, and redacted UI evidence. Neither screenshots of real approval prompts nor provider return material belong in evidence.

## Approval requests in Needs you

A session registers one request with its Tracker item, provider, originating computer, official approval link or device code, and expiry. The local Tracker derives the computer from its own node and resolves the item to its canonical ID. A request with an item appears on the matching Computers row and in Needs you with one Approve login action. iPhone opens the provider in an in-app Safari controller. Web and Mac open the same provider page in the browser.

The requesting session runs the provider readback in the same CLI profile. Tracker then removes the approval action and appends a credential-free completion note to the item's event stream. A browser dismissal does not confirm the attempt. Expiry removes the prompt in both surfaces without creating a confirmed event.

The first live proof is the npm CLI sign-in for 584ex6, followed by Claude Code, Codex and GitHub on dcnuc3. npm's documented web login URL is scoped to npmjs.com and its one-time CLI challenge path. Readback uses npm whoami against the public npm registry in the requesting profile. This approval is for sign-in. Publication remains a separate action in the release item.

## Global login indicator

The authenticated layouts on web, Mac and iPhone show a login-needed dot in the top-right status indicators while an unexpired approval is waiting. Its accessible label includes the pending count. Tapping it opens a list of the same requests and Approve login actions, including requests that were started directly from Computers. Opening or dismissing the list never settles a request. The current layout supplies a shared status group so the navigation work in yfgpgq can place the dot beside the other indicators.
