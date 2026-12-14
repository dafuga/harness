---
name: google-sign-in
description: Use before any task that must be signed in to a Google account or to a site through "Sign in with Google" / "Continue with Google" (OpenAI Platform, Slack, Gmail, Google Cloud, ...), and whenever a Google sign-in, 2-Step Verification, recovery or consent page appears during browser or computer use.
---

## Google sign-in, the provider-approved way (Daniel, 4 Dec 2026, item 4yfwc7)

Daniel wants logins handled automatically "in a way that is approved by the login provider". Google only supports sign-in in a real browser with the user approving on their own device. Automation must never pretend to be a person or hide that it is automated. Pick the first route below that fits the task. Daniel only approves Face ID in his Harness app and taps Yes on Google's prompt. Never ask him to sign in by hand, scan a QR code or pair a device. Never tell him where the login runs.

### 1. Choose the route

1. **Use an API instead of a login.** For Google APIs (Gmail, Drive, Calendar, Cloud), use OAuth 2.0 consent once in a system browser with loopback redirect and PKCE. Store the refresh token in the Vault and use it from then on (`deploy/vault/harness_gmail_consent.py` + `harness_gmail_grant.py`). Use a service account for Google Cloud resources. Workspace domain-wide delegation needs explicit admin approval on the item. If the target site has an admin API (e.g. the OpenAI Admin API creates projects and keys), use a key from the approved secret store. Device-code flow only covers Google's limited-input scopes. App passwords are only for legacy IMAP/SMTP clients and never for web sign-in.
2. **Reuse an existing signed-in profile.** If automation Chrome (`http://127.0.0.1:9333`) or the persistent stock-Chrome profile is already signed in to the right Google account, "Continue with Google" usually needs only the account chooser and consent. Check that first.
3. **Credential Vault login.** Record the registered site and account alias on the task's Tracker item. Any model can run `node scripts/primary-mac-login.mjs preflight <site>`, then `request <site>` once authorized and `finish <site>` after using the verified handoff. Releases that support `request <site> --item <tracker-id>` attach approval to the current task. The registered site selects the reviewed account and action. Vault handles Face ID and script-only password delivery.
4. **No registered site or supported provider.** Escalate to Chief of Staff. Follow the `GENERAL LOGIN:` note on `tracker show 4yfwc7` and the broker's `docs/primary-mac-login-runbook.md` to onboard the site. Declare its HTTPS entry and login button, exact OAuth callbacks, signed-in URL and visible marker, and any reviewed extra verification step. Reuse the shared Google flow for its phone prompt, SetSID redirects, and signed-in handoff. Never improvise a password-typing script in a live session.

### 2. Never (these break Google's rules or look like an attack)

- No stealth plugins, `navigator.webdriver` patching, user-agent, fingerprint or locale spoofing, or residential proxies. No hiding of automation in any other form.
- No solving, clicking through or waiting out a CAPTCHA, "verify you are human" or "unusual traffic" check. Stop and report it.
- No importing cookies or profile files from another machine, profile or person. No session replay.
- No retry loops. One approved live request per approval window. Every failed attempt raises Google's risk score for the account.
- Never choose SMS, voice call, backup codes, "Get help" or account recovery as a factor. Never add or change recovery info, phone numbers, passkeys or security settings. Never turn on "less secure apps".
- Never read, screenshot, OCR or log a password, one-time code, number-match digit, backup code, full Google URL or query string (they carry session state). Log only the origin, path and state name.

### 3. Google sign-in states: what to do

Recognise a state by its origin, path and visible heading together. Google changes paths, so a heading alone is never enough, and neither is a path alone. Paths below are typical (`/v3/signin/...` and `/signin/...` both occur).

- **Account chooser** (`/accountchooser`, `/signin/oauth/accountchooser`; "Choose an account"): Click only the exact expected account from the item's owner-only account file. If it is missing, choose "Use another account".
- **Identifier** (`/signin/identifier`; "Sign in", email field): Fill the expected account identifier from the owner-only file, never from memory or chat.
- **Password** (`/signin/challenge/pwd`; "Welcome", masked field): Vault script-only fill. The model never sees it, and "Show password" stays off.
- **Passkey** (`/signin/challenge/pk`; Chrome passkey dialog): Passkeys live on Daniel's devices. Use a script-only "Try another way" click and go to factor selection. If passkey is the only option, ESCALATE.
- **2-Step factor selection** (`/signin/challenge/selection`; "Choose how you want to sign in"): Prefer the Google prompt ("Tap Yes on your phone or tablet"), then Authenticator (fresh Vault code). Never pick SMS, voice, backup codes or help. Nothing acceptable offered: ESCALATE.
- **Check your phone / tap Yes** (often `/challenge/az` or `/challenge/dp`, may differ; "Check your phone", "Tap Yes"): WAIT. Poll quietly for about 2 min until the page leaves Google or reaches the next known state. Record the device Google names (label only) and whether a number is shown (yes/no). If nothing is approved after 30 s, click Google's own "Resend it" once; never more, never "Try another way", never reload. On timeout, stop and report which page it waited on. Never send a new Vault request on your own. If the prompt never arrives, escalate with the device label so Daniel can check that device (Plan B: Google Authenticator with a fresh code via the Vault request, only with CoS OK).
- **Session cookie hop after approval** (`accounts.youtube.com/accounts/SetSID`, `accounts.google.<cc>/accounts/SetSID` such as `.pt`; usually a blank page for under a second): CONTINUE. This is Google's normal step after a successful factor: it sets the session on its sibling domains, then returns to `accounts.google.com` and the relying party's callback. Request filters and origin checks must allow these exact Google hosts with path `/accounts/SetSID` (GET navigation only). If they don't, the sign-in breaks after Daniel has already approved (incident 4yfwc7, 4 Dec 2026: Face ID and Tap Yes both succeeded, and the workflow stopped on "unexpected origin"). Log only the hostname, never the URL (`sidt` and similar parameters are session tokens).
- **Number match** (same wait page also shows a large 2-digit number): Daniel must tap the matching number on his phone. Never read the number into model context. If the workflow relays it to Daniel's Vault request, WAIT. Otherwise ESCALATE ("number match shown, relay missing") and let it expire.
- **Authenticator code** (`/signin/challenge/totp`; "Enter code"): Request a fresh code through Credential Vault (`codeFor`). Submit it with a script-only step, once.
- **"This browser or app may not be secure" / "Couldn't sign you in"** (`/signin/rejected`, `/v3/signin/rejected`): STOP. Google rejected this browser. Never work around it. Report it so the route changes (persistent stock-Chrome profile, OAuth or API).
- **CAPTCHA / "Verify it's you" with an image or "unusual traffic"** (`/signin/challenge/recaptcha`): STOP and report. Never solve it.
- **Recovery check** (`/challenge/kpe`, `/challenge/kpp`; "Confirm your recovery email/phone"): ESCALATE. Never type recovery info.
- **Optional interstitials** (`/signin/speedbump/*`, `myaccount.google.com/interstitials/*`; "Add recovery phone", "Simplify your sign-in" (passkey enrol), "Protect your account"): Click only "Not now", "Skip" or "Cancel". If there is no skip, ESCALATE.
- **Consent / identity confirmation** (`/signin/oauth/id`, `/signin/oauth/consent`; "Sign in to <app>", "<app> wants to access your Google Account"): Check that the app name and redirect origin match the item. Third-party sign-in should ask only for `openid`, `email`, `profile`. Extra scopes (Gmail, Drive, Contacts) or "Google hasn't verified this app" (unless it is our own client named on the item): ESCALATE.
- **Admin block / disabled account / too many attempts** ("Access blocked by your admin", "Account disabled", "Try again later"): STOP for the day. Alert Chief of Staff. Never change Workspace admin settings.
- **Done** (lands on the relying party's expected origin): Verify the expected account via an API or a page without secrets, then do the task.

**WAIT** means stay on the page and poll for the next state without input, with a hard timeout. **ESCALATE** means `tracker alert <item> "<state> at <time> | path <path only> | request <fingerprint prefix>"`, after which the workflow ends cleanly. **STOP** means end the attempt, restore the baseline and record it on the item. All questions go to Chief of Staff, never directly to Daniel. The only asks to Daniel are approving Face ID and tapping Yes (or the matching number) on his phone.

### 4. Live request protocol

1. Run the synthetic red/green tests for the states you touched first (routed Chromium fixtures, zero Vault calls). Then run the provider `preflight`, which stops before any phone request if the form changed.
2. `tracker alert <item> "REQUEST SENT <HH:MM:SS WET> fingerprint <prefix>"` **before** the request, so Chief of Staff can tell Daniel to approve Face ID and tap Yes.
3. Send exactly one `request`. While Daniel is approving, report states only as path + state name.
4. After the handoff, do the task and verify the result through an API or a page without secrets. For an explicitly authorized tracked task, the adapter can retain the original private Chrome profile after Google returns, including when a later check fails. Keep it in the broker's owner-only directory, never share or copy it, and delete it when the task finishes or one hour after Google returns, whichever comes first. If the task is still open, resume the same profile through its registered adapter without another Vault request. Run `finish` when the task is done. Restore any temporary broker candidate or policy and confirm health independently of profile retention.
5. If the request expires or ends in a STOP state, record it and wait for Chief of Staff before sending another.

### 5. Verifying in the browser (Terra)

Computer-use checks after a sign-in run as Terra child items: `tracker add "<check>" --agent harness --owner <item>`, then `tracker launch <id> --computer mac --model gpt-6.1-terra:medium`. Terra verifies the signed-in result (e.g. project exists, limit set) on pages that show no secrets. Before selecting a browser, Terra lists tabs by title and domain only. Terra never selects a browser that has a sign-in, code or verification tab open (see secret-safe-computer-use).

Related skills: secret-safe-computer-use, credential-broker, computer-hygiene. Related rules: vault-fully-automatic, login-location-hidden, no-device-pairing.
