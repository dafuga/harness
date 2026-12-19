# Credential Vault browser fixture

This image and the `VaultBrowserDockerAdapter` accept synthetic `.test` origins. The fixture
adapter can use a local `network=none` container or an explicitly selected internal Docker network.
Build it from this directory and use the resulting local image ID for the opt-in test. No image is
pushed. The vendored Docker seccomp policy is from [Playwright 1.63.0](https://github.com/microsoft/playwright/blob/v1.63.0/utils/docker/seccomp_profile.json)
under its [Apache 2.0 license](https://github.com/microsoft/playwright/blob/v1.63.0/LICENSE). It
allows the user namespaces needed by the Chromium sandbox. This version also permits the `chroot`
syscall inside Chromium's user namespace. The container does not grant `CAP_SYS_CHROOT` in its
initial namespace.

```sh
docker --context "$fixture_context" build -t harness-vault:fixture deploy/vault
fixture_image=$(docker --context "$fixture_context" image inspect --format '{{.Id}}' harness-vault:fixture)
HARNESS_TEST_VAULT_DOCKER_IMAGE="$fixture_image" HARNESS_TEST_VAULT_DOCKER_CONTEXT="$fixture_context" \
  bunx --no-install vitest run test/credential-vault-browser.e2e.test.ts
```

`recipes/example-console.json` binds the browser script by SHA-256. An ephemeral synthetic reviewer
signs the recipe during the tests. The private executor consumes a sealed password and a separately
sealed SMS or email code, verifies the account and action, and closes the login tab before handoff.
The tests observe provider logout, the security log and its 15-minute recheck on a controlled clock,
and recovery of a browser left by an interrupted supervisor.

## Generated signup passwords

The broker can execute a reviewed `generate-password` write action after one signed phone decision.
The action is scoped to the Tracker item, session, project, environment, account, executor host and
recipe digest. The executor verifies the signup form, generates a 36-character password with 192
bits of randomness, and creates a Keychain entry before filling the reviewed fields over its private
Chromium connection. It submits the form, verifies the account, logs out and destroys the browser.
The broker reports status only. The flow leaves the clipboard untouched and issues no browser lease.

The current executor accepts synthetic `.test` sites on an internal Docker network. Run the broker
from the trusted executor account with browser debugging and recording disabled. Build the Keychain
writer with `xcrun swiftc deploy/vault/store-password.swift -o <private-writer-path>` and give the
broker an unlocked executor Keychain. Use `harness credential serve --password-config <file>` with
the normal socket, trust, state and origin options. The settings file contains:

- `keychain`, `keychainHelper`, `seccomp` and `reviewers`, as absolute paths.
- `image`, a full local Vault image ID, and `dockerContext`, the executor's local Docker context.
- `network`, with the full internal network `id` and an IPv4 `hosts` map for the `.test` origins.
- `entries`, each with a `scope` object containing `project`, `environment` and `host`, and absolute
  `recipe`, `review` and `script` paths.

Each recipe declares a `generate-password` browser write action with an exact signup start path, one
HTTPS origin, a logout path and the reviewed script SHA-256. The script names `identity`, `password`,
`submit`, `verifiedIdentity` and an optional `confirmation` by element ID selector. It declares the
exact same-origin `post` and `result` paths. The executor accepts standard HTML POST signup forms
and checks the result identity against the signed recipe.

Sessions request `harness credential request <recipe> generate-password` with their normal review and
scope options. After the phone approves, `harness credential generate-password <id>` takes the
receipt through `HARNESS_VAULT_RECEIPT`. Keep the request receipt in the session's private workflow.
Use `harness credential status <id>` to read the final result if the execution call disconnects. A
failure after storage may leave the password in Keychain for account recovery. The writer refuses
to replace an existing entry. Check the scoped entry and provider state before requesting a retry.

The paired native inbox needs to select `VaultApprovalIntent.generatePassword` for a reviewed
`generate-password` request after its regular pairing and executor checks. This intent signs the
project and environment with a null sealed payload. The broker refuses a generation decision
carrying a sealed login credential.

The Node-API peer lookup uses `getpeereid` on macOS and `SO_PEERCRED` on Linux. It requires a
supported Node runtime with headers and compiler to build `peer.node`. Bun 1.2.18 does not expose
the accepted socket descriptor. Missing peer credentials fail closed. The fixture runs as one host
user and checks a private lease socket. The macOS relay can grant a separate requester search on its
mode-0700 lease directory and write access on its mode-0600 socket using ACLs. This needs a trusted,
executor-owned mode-0711 runtime directory whose ancestors the requester can traverse. The requester
also needs the lease token and must pass `getpeereid`.

## Local executor setup

In the Harness or Harbor Mac app, open Settings and choose **Set up vault on this computer**.
macOS asks for administrator approval. The same installer is available from the CLI:

```sh
harness vault setup
harness vault status
harness vault remove
```

On macOS, install Colima, Lima and the Docker CLI first. Setup uses the dedicated
harness-vault account and a Colima profile with host mounts disabled. Fresh installs keep
executor data under `/private/var/db/hv`, separate from macOS login homes. Run Setup or
Repair again after an interruption or if you need to start the engine after reboot.
Removal retains the private data under the root-owned journal's archive.

In a dedicated Linux environment, install systemd, uidmap and matching versions
of Docker Engine and its rootless extras.

The installer starts an executor-owned rootless Docker service. A Linux host where
agents have passwordless sudo still requires a separately controlled Vault VM.

Setup reports local engine readiness. Browser sandbox, requester isolation and
synthetic provider qualification are verified separately before provider use.
Repair preserves the home of a journaled legacy install under `/Users`. If macOS blocks
archiving that home, the installer stops with the original data intact. An administrator
can retry `harness vault remove` from a terminal already authorized for Full Disk Access.
To qualify the installer in a macOS operator session, run
`bash test/support/vault-setup/macos-smoke.sh`. It uses a fresh temporary account
and private VM profile, checks repair and removal, and deletes its test data.

On MB2, `mb2-cross-user.sh` qualifies the existing synthetic SMS fixture on the dedicated
engine. It runs the fixture supervisor as `harness-vault` and uses the unprivileged system test
identity `_www` to inspect the roster through the actual Chromium lease. The owner UID is refused
even with that attachment. The launcher hashes the reviewed source archive, bundled client and Bun
binary before starting the test processes. The attachment travels over private pipes, and the
temporary files and guest are removed after the run. This fixture exercises the relay boundary.
Enrollment and end-to-end request submission from a real user session have their own acceptance.

## Native approval and legacy wire checks

On macOS, `bunx --no-install vitest run test/credential-vault-ios.e2e.test.ts` compiles the native
Vault sources and checks them against the Harness broker and the standalone broker's synthetic
`vault-add` vector from revision `cd792c0`. The test uses a disposable software signing key and no
Keychain entries. Physical Face ID, pairing and save/reopen are acceptance checks on the iPhone.

## Secret-safe session setup

Run `bash deploy/vault/install-secret-safe-skill.sh` as the session owner to install the
same skills for Codex and Claude: `secret-safe-computer-use` and `google-sign-in`
(provider-approved Google sign-in states, what to wait on and what to escalate). For a managed profile, set its `HOME` or provide its
`CODEX_HOME` and `CLAUDE_CONFIG_DIR` explicitly. The Harness Tracker launcher also
puts the rule at the head of the brief for native and Docker workers. See
[provider recipes](secret-safe-computer-use/recipes.md) for the capture and transfer paths.

Enable transcript detection on a Tracker node by adding `transcriptRoots` to its
existing watchdog configuration. List the actual Codex `sessions` and Claude
`projects` directories, including managed profiles when present. Use absolute paths.
On nodes without a pane watchdog, set `hostEffects.watchdog` to an object containing
only `transcriptRoots` to enable scanning without pane inspection, nudging or recovery.
A node whose `hostEffects.launch` is `managed` always watches its own tmux panes with
that launcher's tmux, so context handoffs relaunch without Chief of Staff.
The scanner reads newly written text in JSONL files named with provider session UUIDs.
It also sees tool output embedded in those records. It never opens screenshot images,
audio, or other binary attachments. Restrict access to transcripts and configure
retention independently.

After enabling, the watchdog records a local starting timestamp and scans files
modified since that point. It maintains byte cursors across restarts and emits one
open rotation task per credential type per transcript. A later occurrence after
closure reopens that task. The Tracker alert carries the
credential type, session UUID and byte position. A managed launch marker can link it
to the source item. Unlinked hits still open a flagged rotation item. Review provider
metadata to identify and rotate affected credentials without reopening the output.
