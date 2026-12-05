# Secret creation and rotation recipes

Bind every run to the approved provider account, project, target environment, scope and
destination. The operator reviews the producer and destination commands or the browser
recipe and sink binding before the action. Keep request bodies, response bodies, traces,
screenshots, browser video, clipboard and debug logging out of the run. A receipt can
include the non-secret credential ID, scope, store name, version and verification result.

## Google OAuth web client

Use the Credential Vault's disposable browser for Google Auth Platform → Clients. Prepare
branding and audience ahead of time and verify the exact project and Google account in the
script. Select Web application and set the approved origins and redirect URIs. The script
owns the final **Create** click and reads the generated client ID and secret from the
resulting dialog on the expected origin. For a server-side token exchange, pass just the
secret to the backend's configured secret store. For browser-only Google Identity Services,
return only the client ID and close the dialog without extracting the unused secret. Store
no client JSON in Downloads. If the console requires a download, qualify a script that uses
an in-container stream or private tmpfs, validates the expected client ID and extracts
only the necessary field before wiping it. Destroy the browser before returning any
receipt. [Google OAuth setup](https://developers.google.com/identity/oauth2/web/guides/get-google-api-clientid)

## Stripe

- **API key.** In the authenticated disposable browser confirm the account and test or
  live mode before creating a restricted key or revealing an existing permitted secret.
  Capture the unmasked value directly from the result and write it to the scoped Stripe
  API-key binding. Check the assigned permissions and confirm an allowed read with the
  deployed secret. [Stripe API keys](https://docs.stripe.com/keys)
- **Webhook signing secret.** Use the authorized Stripe API to create the endpoint when
  applicable. Pass the creation response's `secret` to the receiver's signing-secret
  binding and keep the endpoint ID for verification. For an existing endpoint or a
  Dashboard-only rotation, use the script-only browser on the exact endpoint and mode.
  Validate a synthetic event signature through the normal receiver. Do not substitute a
  local Stripe CLI listener secret for a Dashboard endpoint secret.
  [Stripe webhook API](https://docs.stripe.com/api/webhook_endpoints/create)

## Cloudflare

For a personal dashboard identity check, use the broker's `cloudflare`
command with the `google-personal` Vault entry. The script preflights Google's
callback to Cloudflare and verifies the exact personal account and profile
before signing out in the disposable browser. A missing Google option or
unmatched account stops the run and alerts Chief of Staff. The dashboard check
and the account-owned API issuer are separate approvals.

Bind `cloudflare_issuer.py` in the owner-only broker policy as one fixed command
per lane. Use absolute paths to the reviewed Harness and credential-broker
releases. The command arguments are `<r2|access> <private-directory>
<bootstrap-token-id> <node-path> <broker-cloudflare-issuer-vault-write-path>
<add|update>`. Obtain the exact bootstrap token ID and mode-0700 destination from
the approved binding. The bootstrap credential enters only through the broker's
phone-approved stdin as `{"authorization":"…"}`. It must be an account-owned
credential for the pinned personal account with authority to mint and revoke
the requested issuer. Verify that binding before enabling the action.

The runner requests a 10-minute API issuer and verifies the returned account or
bucket policies. It pipes the value to the pinned broker writer for
`cloudflare-personal-r2-issuer` or `cloudflare-personal-access-issuer`, and waits
for the paired iPhone's stored receipt before issuing. Configure `add` for a new
entry or `update` only for a confirmed existing entry. The runner uses the issuer
once and revokes it through the bootstrap credential, including when storage is
denied or issuance fails. The next approved run can update the Vault entry that
contains the revoked token. The API runner never opens the dashboard.

- `r2` issues an account-owned, 90-day Object Read & Write token for
  `buildflexity-dev-assets` in the personal account. It derives and records the
  S3 pair in `buildflexity-dev-r2.json`. The BuildFlexity owner installs the pair
  in Pages Preview and the dedicated Google development secrets, then verifies
  object access and denial outside the bucket.
- `access` issues a 90-day Access service token and creates a self-hosted application
  for `tracker-hub-mac.novaylo.com/sync/owner/outgoing-drafts` with that single
  Service Auth rule. It reads the app and policy back before recording the pair
  in `harness-outgoing-drafts-access.json`. The gateway owner retains the
  exact-path origin guard and verifies unauthenticated and neighboring paths.

Each lane checks account resources and the empty destination before target
issuance and writes a mode-0600 record once. It clears the target pending marker
after a successful store or confirmed provider rollback with no local record.
If the provider result or rollback is uncertain, use the reviewed private
`cloudflare_runner.py <r2|access> reconcile <private-directory>` command with a
fresh scoped read grant. The command makes only GET requests and prints only
validated IDs for the named resources. Check the private destination separately.
For an issuer pending marker, inspect the exact issuer name and expiry in the
personal account and confirm revocation or expiry before clearing the marker.
Resolve both provider and store state before retrying an interrupted operation.
[Create account API tokens](https://developers.cloudflare.com/fundamentals/api/how-to/create-via-api/)
[R2 authentication](https://developers.cloudflare.com/r2/api/tokens/)
· [Cloudflare Service Auth policy](https://developers.cloudflare.com/cloudflare-one/access-controls/policies/common-policies/)

## Nudge account inventory and destination bindings

`nudge_ads_inventory.py google|meta [directory]` reads a scoped authorization packet
by private stdin. Create the Google Vault entry with an `accessToken` from a
dedicated user who has effective **Read-only** access to customer `971-030-8456`
and the approved `developerToken`. Check inherited manager access so the user
has no conflicting write role. The Google Ads OAuth scope is shared by read
and write operations, so the Google Ads user role supplies the read restriction.
Meta requires `accessToken` with `ads_read` for CAD account
`1188876470230217`. The only results are the pinned account identifiers and typed
account metadata. Use the directory argument in broker actions to write the
metadata receipt when child stdout is disabled.

`nudge_destination_binding.py signing|slack <policy> <directory>` writes one mode-0600
record in the approved store. The policy is a mode-0600 file carrying the approved
environment and exact identity. Signing requires product `nudge`, the sender's key ID
and a private `secret` packet for the sender's `MARKETRELAY_INGEST_SECRET` and
MarketRelay's product/key-scoped `MARKETRELAY_INGEST_SECRETS_JSON`. Slack requires
the exact workspace, bot and private channel IDs and a `botToken` packet. The runner
checks identity and channel membership with `auth.test` and `conversations.info`.
The receipt binds the value to `SLACK_BOT_TOKEN` and `SLACK_REPORT_CHANNEL_ID`.

The fixed commands can read the packet from a reviewed CLI's private pipe or as the
JSON password of a Vault entry in a scoped broker action. Confirm each exact entry
and destination before staging that action. Test with network-free fixtures via
`python3 -m unittest discover -s deploy/vault -p '*_test.py'`.
[Google Ads API access model](https://developers.google.com/google-ads/api/docs/oauth/access-model)
· [Meta Ad Account](https://developers.facebook.com/docs/graph-api/reference/ad-account/)
· [Slack conversations.info](https://docs.slack.dev/reference/methods/conversations.info/)

## OpenAI

For automation, prefer a service account in the exact project and create its scoped,
expiring key with the Admin API from the executor's approved identity. The new key
response's `value` goes directly to the store. For an approved dashboard-only user key,
script the project selector, creation and one-time reveal in the disposable browser.
Verify scope and registration through metadata without a model request.
[OpenAI API keys and service accounts](https://developers.openai.com/api/docs/guides/api-keys)

### Fluora Demo project key

`deploy/vault/openai_project_key.py` runs inside a trusted executor. Bind its reviewed
revision to the Personal organization, the dedicated active `Fluora Demo` project,
its workload service account, and the primary Mac user. The executor supplies one
private stdin JSON packet with `project_id`, `service_account_id`, and `admin_key`.
Resolve the Admin API credential inside Vault. The executor must authorize the
action and match those IDs to its approved binding before opening that credential.

The script uses `https://api.openai.com` and refuses redirects. It checks both
resource IDs and existing key metadata, applies the USD 5 monthly hard limit and
reads back enforcement before creating `Fluora Demo Realtime`. The key expires after
24 hours and has the `api.model.request` scope required by the demo's Realtime
WebSocket. The script publishes `OPENAI_API_KEY` atomically to the execution user's
`~/.secrets/openai.env` with mode 0600. The existing owner-controlled directory must be
present. The stdout receipt contains only IDs, the scope, expiry and limit amount.
The script uses no inference endpoint. OpenAI's spend-limit enforcement can lag.

An existing destination or same-name key requires reconciliation before any retry.
If a known newly created key cannot be saved, the executor attempts to revoke it
and reports the outcome. For an uncertain creation response, use the project's key
metadata to check for an orphan first. Creating the dedicated project or service
account, if absent, is a separate preflight in the approved organization.
[Spend limits](https://developers.openai.com/api/docs/guides/spend-limits)
· [Service-account key creation](https://developers.openai.com/api/reference/resources/admin/subresources/organization/subresources/projects/subresources/service_accounts/subresources/api_keys/methods/create)
· [API permissions](https://developers.openai.com/api/docs/guides/rbac)

## Twilio

Bind the correct account or subaccount and region. Use the Key Resource v1 API for a
supported Standard or Restricted key. Write `secret` into the writer bound to that
project and pair it with the returned non-secret `sid`. For a console-only action the
runner captures the secret from the one-time result. Keep Account SIDs and Key SIDs
separate from tokens and key secrets. [Twilio Key Resource v1](https://www.twilio.com/docs/iam/api-keys/key-resource-v1)

## npm

Use the supported granular `npm token create` CLI or the runner's npm website recipe.
Limit packages or organizations and expiry. Use the CLI's structured output inside the
private producer to emit only the newly issued token to the relay. Route OTP through
the Vault; if the CLI needs model-visible interaction or cannot return machine-readable
output for that version, use the reviewed browser route. Verify metadata and target
access privately before revoking an old token. [npm token](https://docs.npmjs.com/cli/v11/commands/npm-token/)

## GitHub fine-grained token for BuildFlexity QA

The QA subscriber needs a dedicated token named `buildflexity-slack-qa-github-issues`
for owner `dafuga`, repository `dafuga/buildflexity` only, Issues read/write,
Metadata read, and a 90-day expiration. The already authorized automation Chrome session
may require another GitHub confirmation before opening the token form.

The candidate browser producer opens a task-owned background tab in automation Chrome,
installs the privacy mask before navigation, verifies the repository and permission rows,
and pipes one value directly to the reviewed Python sink. The sink verifies the GitHub
identity and Issues endpoint before writing to
`buildflexity-app/buildflexity-slack-qa-github-issues-token`. Output is limited to
fixed status messages.

First run the dummy browser canary on `harbor-mbp-2` with
`node --test deploy/vault/github_issues_token_capture.test.mjs`. It uses isolated
headless Chrome, a loopback fixture, and a Python sink with both providers stubbed.
The canary exercises a delayed submission, result masking, and rejection of scope drift.
Refresh the fixture when the GitHub form changes, using nonsecret form metadata.

On the primary Mac, `node deploy/vault/github_issues_token_capture.mjs --scope-only`
prepares and verifies the exact live form without submitting. Use the protected-action
phone flow if GitHub requests it. Keep `--issue-once` gated on a successful live dry
run, review of the exact capture revision, a passing dummy canary, and confirmed
writer access. After issuance, check the enabled Secret Manager version without
reading its value. If issuance or storage is unconfirmed, reconcile GitHub and Secret
Manager state before any retry.

Run the offline sink tests with
`PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s deploy/vault -p github_issues_token_store_test.py`.
[GitHub fine-grained token form and expiration options](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens)

## Slack bot token (BuildFlexity Alerts)

Pinned binding `harness/slack-smoke/buildflexity-alerts/bot@1`: app `A0CM4RZ3508`, workspace
`T0CHRK2DS0M`, destination channel `C0CL8D6PCLS`. Run `deploy/vault/slack_bot_token.py` as the
producer and `deploy/vault/slack_binding.py store` as the writer through `secret_pipe.transfer`
with recipe `slack-bot-token`. The producer reads one private 0600 packet file (the bot token
from the app's approved OAuth install, as either the `oauth.v2.access` result or `{"token"}`),
deletes it, and checks the app, workspace, `bot` token type, `chat:write` grant and, through
`auth.test`, the bot ID and bot-user ID. A bare token needs `--expect-bot-id` and
`--expect-bot-user-id` because `auth.test` does not return the app ID. With `groups:read` it also
checks that the bot is a member of the private channel. Without it the receipt says
`unverified-no-groups-read`, and the one send fails safe with `not_in_channel` if the bot was
never invited. The producer writes only IDs, the grant and PASS or FAIL to `--receipt` (0600).
The writer refuses any receipt that is not a PASS for the pinned app, workspace and channel.

The store keeps `bot.token` and `bot.receipt.json` at mode 0600 under
`<root>/harness/slack-smoke/buildflexity-alerts/` (an owner-only directory). The smoke
consumer reads `python3 deploy/vault/slack_binding.py emit <root>`, which re-checks the receipt and
provides the `{"token"}` packet to its private pipe.

`deploy/vault/slack_install.py` performs the exchange inside a trusted executor. The
executor authorizes the existing app, workspace and binding, verifies and consumes
the OAuth callback state, and resolves the app-specific OAuth client secret in Vault.
It passes one private stdin JSON packet containing `app_id`, `workspace_id`,
`client_id`, `client_secret`, `code`, and `redirect_uri`. Use the originally approved
HTTPS redirect URI, or `null` when the authorization request omitted it. The callback
code is single-use and stays inside the executor.

The script sends Basic client authentication and the code to the fixed Slack Web API
origin and refuses redirects. The returned workspace, app, bot type and bot user
must match. The grant must include `chat:write`. It can also include the app's existing
`incoming-webhook` grant. The runner verifies the Slack token through `auth.test` and
writes it and a metadata receipt to the existing owner-only
`~/.local/state/harness/vault` root in the pinned binding. This grant cannot read
private channel membership, so the receipt records membership as unverified. The
one-message smoke is handled separately by `tm6ynf`. If an exchange result is uncertain
or a binding already exists, reconcile the installation first. Uninstalling the app
could disrupt existing webhook notifications.

Qualify both private issuance paths without provider credentials using
`python3 -B -m unittest discover -s deploy/vault -p '*_test.py'`.
The dummy canary runs the stdin entry point, mock provider HTTP API and real sink.
The current Harness browser executor accepts `.test` recipes. Live execution still
requires the approved private Admin API or Slack OAuth inputs described above.
[Slack OAuth exchange](https://docs.slack.dev/reference/methods/oauth.v2.access/)
· [auth.test](https://docs.slack.dev/reference/methods/auth.test/)

## Harbor Google Calendar Desktop test client

The one-off primary Mac recipe is pinned to Daniel's signed-in Chrome and the
unbilled `harbor-calendar-oauth-test` project. Verify Testing consent, Daniel as
the only test user, and the Calendar scopes before running it. Check the client
list for an existing registration and check that the final destination is absent.
The Desktop application uses Google's loopback redirect.

Run `python3 -B deploy/vault/harbor_google_oauth_download.py live`. After READY,
launch `harbor_google_oauth_capture.js` as a bookmarklet from the exact project
client list in a task-owned tab. Strip JavaScript line comments before flattening
the source for the bookmarklet. Verify the address field before triggering it.
The runner obscures the document and hides it from accessibility before opening
the form. It selects Desktop, fills the pinned name and clicks Create at most
once. The observer clicks only the documented Download JSON control in the
success dialog. Keep captures disabled and close the masked task tab after the
watcher finishes, including on failure. Read back the live Clients list in a
separate safe tab and reconcile the registration before any retry.

The watcher requires Chrome's current download folder `~/Downloads` to be
owner-only, validates the new export against the pinned project, Desktop type,
client ID and endpoints, then atomically installs it in owner-only mode
`0600` at `~/.secrets/harbor-google-oauth-test.json`. It removes the download
after storage. If the transfer fails, check metadata in Downloads and the
provider list before retrying. Receipt fields are project ID, public client ID
and outcome. Apple Events and Chrome download settings stay as configured.
Use `canary` with a dummy browser download to prove the transfer before any live
action. Run `node --test deploy/vault/harbor_google_oauth_capture.test.cjs` to
check mask ordering and origin guards without a live provider action.
[Google desktop OAuth and PKCE](https://developers.google.com/identity/protocols/oauth2/native-app)

## Bind the destination

- Run the reviewed producer and writer through `deploy/vault/secret_pipe.py` from the
  trusted executor. It waits for successful production before feeding the writer's
  stdin. Pass the recipe name to select a single credential field from a private
  JSON response. Accepted names are `google-oauth-web-client`, `stripe-webhook`,
  `cloudflare-token`, `openai-service-account-key`, `twilio-key`, `npm-token`, and
  `slack-bot-token`.
  For a reviewed raw producer omit the recipe and emit exactly the bytes the writer expects.
- For a Worker use `wrangler secret put NAME --env ENV` through the correct account
  profile. For GitHub use `gh secret set NAME --repo OWNER/REPO --env ENV` with stdin.
  For Google Secret Manager, use an existing scoped secret with
  `gcloud secrets versions add NAME --project PROJECT --data-file=-`.
  [Wrangler commands](https://developers.cloudflare.com/workers/wrangler/commands/general/)
  · [GitHub CLI](https://cli.github.com/manual/gh_secret_set)
  · [gcloud Secret Manager](https://docs.cloud.google.com/sdk/gcloud/reference/secrets/versions/add)
- For macOS Keychain use a reviewed stdin reader that writes via Security.framework
  under the intended service and account. Keep values out of `security` CLI arguments.
- For browser capture, the signed script declares the trigger, exact result path and
  secret locator. The executor resolves its sink from the approved recipe digest and
  write action before login. Scope the browser to the provider, disable attachment and
  recording, and destroy it in the executor's finally block. A failed write after
  creation leaves provider state uncertain. Check the provider or revoke the orphaned
  credential through the executor before retrying.

These are operator recipes. The current Harness browser executor admits synthetic
`.test` origins. Live adapters need provider-specific identity checks, signed selectors,
approval and destination bindings before enablement.

## Harness Gmail self-send grant

This is a one-test binding under the dedicated Google project
`harness-gmail-outgoing-test`. The policy file contains exactly `project`,
`clientId`, `account`, and `threadId`. Put it in the trusted executor's
owner-only storage and use the fixed personal test mailbox and a pre-existing
self-thread whose subject starts with `[Harness test]`. Approval uses only
`gmail.send` and `gmail.metadata`. Gmail's metadata grant is mailbox-wide at
the provider. This recipe and the Tracker test binding only read the pinned
thread's Message-ID, Subject, and References. They request no bodies, snippets,
or attachments. [Gmail scopes](https://developers.google.com/workspace/gmail/api/auth/scopes)
· [Thread metadata](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.threads/get)

### After 08:00 Lisbon

1. Review both the Gmail patch and the outgoing drafts patch. Select the
   dedicated Google project and verify its project number, External Testing
   audience, sole personal test user, Gmail API, and the exact two requested
   scopes. Create the project and its dedicated Desktop client if needed
   through a reviewed, script-only provider setup. Pin its exact client ID in
   the owner-only policy. Use the official Desktop client JSON as a private
   pipe input, with model attachment and recording disabled.
2. Verify the Vault's reviewed runner and private destination before requesting
   phone approval. The browser launcher must accept the consent URL over stdin,
   use a disposable script-only browser, reach the executor's loopback callback,
   and tear down after consent. The trusted Tracker driver must be able to read
   the private grant while ordinary agent processes cannot. A passed synthetic
   check does not qualify either live boundary.
3. Request Daniel's phone approval for this Gmail enrollment only. After
   approval, the trusted executor pipes the Desktop client packet into
   `python3 deploy/vault/harness_gmail_consent.py POLICY PRIVATE_DIRECTORY PRIVATE_BROWSER_LAUNCHER`.
   The receiver creates ephemeral state and PKCE, handles one matching loopback
   callback, verifies the exact granted scopes and the required reply headers,
   and creates `gmail-self-test.json` at mode 0600. The binding expires within
   24 hours. A failed enrollment requires checking provider grant state before
   retrying. No approval or exchange should occur before the daytime window.
4. After separate installed-release authorization, configure the Tracker Gmail
   binding with the same `account` and `selfTestThread` as the policy, and a
   trusted owner-controlled `tokenDriver`. The driver takes no arguments from
   Tracker and runs `python3 deploy/vault/harness_gmail_grant.py refresh POLICY PRIVATE_DIRECTORY/gmail-self-test.json`.
   The short-lived credential travels only in Tracker's private capture pipe.
   Verify readback of the exact released surfaces and the unavailable Send
   control on a synthetic foreign recipient without contacting Gmail.
5. Create one Tracker reply draft on the approved self-thread. Address it only
   to the pinned mailbox, leave Cc empty, preserve the original subject starting with
   `[Harness test]`, and state that it is a test in the body. Inspect the real
   Chief of Staff card. Send one daytime Tracker ask for Daniel to tap Send
   himself. Confirm one receipt in the original thread by exact ID, check the
   same receipt in Tracker and the card, then remove the test binding and
   revoke the ephemeral Google grant through the reviewed executor.
