# Provider fakes: Twilio and Stripe API definitions, test modes and webhook rules

Research for dafuga/harness#977, part of map #973. It covers module fakes built from each provider's published API definition, plus one real-path check per pilot capped at $2.

All facts were read on 2026-12-05 from primary sources only: provider docs, official GitHub repos and official CLIs. Each claim gives its URL. Facts the sources did not state are marked **unconfirmed**. Lines marked "inference" are our reading, not the provider's.

## Summary

| Question | Twilio | Stripe |
|---|---|---|
| 1. API definition | `twilio/twilio-oai`. Pin a git tag (latest `2.12.0`). Webhook payloads and TwiML have **no** machine-readable schema. | `stripe/openapi`. Pin a git tag (latest `v2603`) and send `Stripe-Version: 2026-11-18.endive`. `fixtures3.json` has sample objects. |
| 2. Free vs paid | Test credentials are free but run no TwiML and send no webhooks. The real webhook path needs a live or trial number, which costs money: about $1.16 for 1 inbound minute plus 1 month of a number. | Everything in a sandbox is free; no funds move. The $2 cap only matters in live mode, where a card costs 2.9% + 30c. |
| 3. Simulate and sign | No official replay. `twilio webhook:invoke` (labs plugin) sends signed fakes. Signature is HMAC-SHA1, base64, over URL + sorted params. | `stripe trigger`, `stripe listen`, `stripe events resend` and test clocks. Signature is HMAC-SHA256, hex, over `t.body`, with a 300 s tolerance. |
| 4. Retries, duplicates, ordering | Set per URL with `#rc`/`#rp` (default 1 retry, on connect failure only). Hard 15 s voice timeout. Status callbacks can arrive out of order (`SequenceNumber`). | Live: retries for up to 3 days. Sandbox: 3 retries over a few hours. No ordering guarantee, and duplicates are possible. `Idempotency-Key` keys last 24 h or more. |

---

## Twilio

### T1. Machine-readable API definitions

- **Repo:** https://github.com/twilio/twilio-oai. It is GA and "automatically kept up to date and used to validate Twilio API requests" (README).
- **Layout:** `spec/json/` and `spec/yaml/` hold the same files, named `twilio_<product>_<version>`. Examples: `twilio_api_v2010`, `twilio_voice_v1`, `twilio_messaging_v1`, `twilio_numbers_v2`, `twilio_lookups_v2`. Listing: https://github.com/twilio/twilio-oai/tree/main/spec/json
- **Calls, Messages and IncomingPhoneNumbers** are in `spec/json/twilio_api_v2010.json`. It is OpenAPI 3.0.1 with server `https://api.twilio.com`, and its paths have the form `/2010-04-01/Accounts/{AccountSid}/Calls.json`. Calls POST takes `Url`, `Twiml`, `FallbackUrl`, `StatusCallback`, `StatusCallbackEvent`, `Timeout` and other parameters.
- **Pinning:**
  - Tags are plain semver with no `v`. The latest is `2.12.0` (2026-12-03), from `gh api repos/twilio/twilio-oai/releases/latest`.
  - Releases have no assets, so pin the raw file at a tag: `https://raw.githubusercontent.com/twilio/twilio-oai/2.12.0/spec/json/twilio_api_v2010.json`.
  - `info.version` inside the file is `1.0.0`, so it can't identify a version.
  - Changes are listed in https://github.com/twilio/twilio-oai/blob/main/CHANGES.md
- **Webhook payloads are not in the spec.** `twilio_api_v2010.json` has no `webhooks` or `callbacks` section. `twilio_webhooks_v1.json` is the separate Webhooks *configuration* API (shared keys, rules), not payload schemas. The fake must take its webhook parameters from these doc tables:
  - Incoming voice call: `CallSid, AccountSid, From, To, CallStatus, ApiVersion, Direction, ForwardedFrom, CallerName, ParentCallSid, CallToken` and the geo fields. https://www.twilio.com/docs/voice/twiml
  - Call status callback adds `CallDuration, Duration, SipResponseCode, RecordingUrl, Timestamp, CallbackSource` (`call-progress-events`) and `SequenceNumber`. https://www.twilio.com/docs/voice/api/call-resource
  - Incoming SMS: `MessageSid, AccountSid, MessagingServiceSid, From, To, Body, NumMedia, NumSegments, MediaUrl{N}, MediaContentType{N}`. https://www.twilio.com/docs/messaging/guides/webhook-request
  - SMS status callback: `MessageStatus, ErrorCode, RawDlrDoneDate`. "Twilio occasionally adds new properties without advance notice," so fakes and parsers must accept unknown fields. https://www.twilio.com/docs/messaging/guides/track-outbound-message-status
- **TwiML has no published XSD.** Error 12200 refers to "the Twilio Markup XML schema" without linking it (https://www.twilio.com/docs/api/errors/12200). Whether an XSD exists is **unconfirmed**. The usable definitions are the docs and the SDK TwiML builders, such as `twilio-node` `twiml.VoiceResponse`. Twilio treats a response as TwiML when its type is `text/xml`, `application/xml` or `text/html`. https://www.twilio.com/docs/voice/twiml

### T2. Test credentials, and what costs money

Source: https://www.twilio.com/docs/iam/test-credentials unless another URL is given.

- **Endpoints that work with test credentials:**
  - `POST .../IncomingPhoneNumbers`, `POST .../Messages` and `POST .../Calls` (2010-04-01)
  - `GET https://lookups.twilio.com/v2/PhoneNumbers/{n}`
  - Any other resource returns **403**.
- **What test credentials don't do:**
  - They don't charge the account or change its state.
  - They don't connect to real phones.
  - Test calls **don't fetch `Url` and run no TwiML**.
  - Test calls and SMS **trigger no status callbacks**.
- **Other limits:** you can't use a live number as `From`, `MessagingServiceSid` isn't supported, and you can't log in to the CLI with test credentials. Input is validated as it would be live.
- **Magic numbers:**

| Field | Value → result |
|---|---|
| IncomingPhoneNumbers `PhoneNumber` | `+15005550000` unavailable (21422) · `+15005550001` invalid (21421) · `+15005550006` OK |
| IncomingPhoneNumbers `AreaCode` | `533` none available (21452) · `500` available |
| Messages `From` | `+15005550001` invalid (21212) · `…0007` not owned or not SMS-capable (21606) · `…0008` queue full (21611) · `…0006` OK · any other → 21606 |
| Messages `To` | `+15005550001` invalid (21211) · `…0002` can't route (21612) · `…0003` no international permission (21408) · `…0004` blocked (21610) · `…0009` can't receive SMS (21614) |
| Calls `From` | `+15005550001` invalid (21212) · `…0006` OK · any other → 21210 |
| Calls `To` | `+15005550001` invalid (21217) · `…0002` can't route (21214) · `…0003` no international permission (21215) · `…0004` blocked (21216) |

- **Costs on a live account (US):**
  - Voice (page says current as of October 2026): inbound local $0.0085/min, inbound toll-free $0.0220/min, outbound $0.0140/min. A local number is $1.15/month and toll-free $2.15/month. https://www.twilio.com/en-us/voice/pricing/us
  - Calls are billed by the minute. https://www.twilio.com/docs/voice/api/call-resource
  - SMS: $0.0083 per segment plus a carrier fee of about $0.0035–0.005. A failed message costs $0.001. https://www.twilio.com/en-us/sms/pricing/us
- **Trial account:**
  - You can send only to verified numbers, up to 5.
  - Free units are included, such as 100 SMS and 75 voice minutes.
  - Use is limited to the sign-up country, and the trial lasts 30 days. https://www.twilio.com/docs/usage/tutorials/how-to-use-your-free-trial-account
  - The exact wording of the trial message prefix is **unconfirmed**.

**What this means for the real-path check:** test credentials **cannot** exercise webhook → TwiML → status callback. That path needs a live or trial account with a real number.

- A trial covers it for free, but only with verified numbers.
- On a paid account, one inbound minute plus one month of a local number is about $1.16, under the $2 cap. Release the number afterwards (inference).

### T3. Simulating webhooks, and the signature

- **No official replay or re-send.** The Console Debugger records the webhook's HTTP request and response (https://www.twilio.com/docs/usage/troubleshooting/debugging-your-application), but there is **no documented way to re-send one (unconfirmed)**.
- **The Twilio CLI no longer tunnels to localhost.**
  - ngrok was removed in CLI 6.0.0 (2025-06-24), per https://github.com/twilio/twilio-cli/blob/main/CHANGES.md
  - `phone-numbers:update` rejects localhost URLs, per https://github.com/twilio/twilio-cli/blob/main/src/commands/phone-numbers/update.js
  - The docs suggest ngrok, a reachable server, or curl/Postman to send mock requests. https://www.twilio.com/docs/usage/webhooks/getting-started-twilio-webhooks
- **Signed fakes:** `twilio webhook:invoke URL --type=voice|sms -d Key=Value --auth-token …` from `@twilio-labs/plugin-webhook` sends a request "including valid `X-Twilio-Signature`". The plugin has had no update since 2022. https://github.com/twilio-labs/plugin-webhook
- **Dev Phone:** `twilio plugins:install @twilio-labs/plugin-dev-phone` adds a browser phone. It needs a spare number on an **upgraded** (non-trial) account, so it costs money. https://github.com/twilio-labs/dev-phone
- **X-Twilio-Signature algorithm** (https://www.twilio.com/docs/usage/security), quoted:
  1. "Take the full URL of the request URL you specify for your phone number or app", including the query string.
  2. "If the request is a POST, sort all the POST parameters alphabetically", then "append the variable name and value (with no delimiters) to the end of the URL string."
  3. "Sign the resulting string with HMAC-SHA1 using your AuthToken as the key".
  4. "Base64-encode the resulting hash value."
- **Key:** the **primary** AuthToken. After a secondary token is created, the previous one is still used until it is promoted.
- **Ports:** HTTP and HTTPS SMS, and HTTP voice, *keep* any port in the URL. HTTPS voice *drops* the port before signing.
- **Encoding:** don't decode or re-encode the URL. https://www.twilio.com/docs/usage/webhooks/webhooks-security
- **How twilio-node's `validateRequest` handles URLs and repeated parameters:**
  - It tries the URL as received, then with and without the default port, then a `new URL()`-normalised form.
  - A repeated parameter is signed once per value, with its values sorted.
  - Source: https://github.com/twilio/twilio-node/blob/main/src/webhooks/webhooks.ts
  - Fakes should sign with the same function they will be checked against.
- **JSON bodies:** Twilio adds a `bodySHA256` query parameter, the hex SHA-256 of the raw body. That query parameter is inside the signed URL. Check it with `validateRequestWithBody`. https://www.twilio.com/docs/usage/webhooks/webhooks-security
- **URL fragment:** the `#…` connection-override fragment is **excluded** from the signature. https://www.twilio.com/docs/usage/webhooks/webhooks-connection-overrides
- **Shared-key signing:** the Webhooks configuration API can sign with a shared key using `HMAC_SHA256` or `HMAC_SHA1`. Requests then carry `X-Twilio-Webhooks-Signature-Settings: key=<id>,algorithm=<alg>`. Without that header, verify with the auth token. https://www.twilio.com/docs/usage/webhooks/webhooks-security
- **HTTPS:** self-signed certificates are rejected. https://www.twilio.com/docs/usage/security

### T4. Retries, duplicates and ordering (failure rows)

Connection overrides are set in the URL fragment, e.g. `https://x/hook#ct=500&rt=1000&tt=15000&rc=2&rp=4xx,5xx,ct,rt`. Source: https://www.twilio.com/docs/usage/webhooks/webhooks-connection-overrides

| Key | Meaning | Range | Default |
|---|---|---|---|
| `ct` | connect timeout, ms | 100–10000 | 5000 |
| `rt` | read timeout, ms | 100–15000 | 15000 |
| `tt` | total time including retries, ms | 100–15000 | 15000 |
| `rc` | retry count | 0–5 | 1 |
| `rp` | retry on | `4xx,5xx,ct,rt,all` | `ct` |
| `sni` / `e` | SNI / edge locations | `y,n` / edge ids | `y` / `ashburn` |

- **Defaults:** a request is retried **once**, and only on a **connect** failure. Twilio "doesn't retry partial responses".
- **Voice timeout:** voice has a "hard upper timeout of 15 seconds" on call-related requests.
- **Connect and response timers** (error 11205, https://www.twilio.com/docs/api/errors/11205):
  - Connect: 10 s, as two 5 s attempts.
  - Response: 15 s in total, with connect time counted.
  - When either expires, Twilio fails the request, fires a notification and tries the **fallback URL**.
  - The fallback is `VoiceFallbackUrl` on the number, or `FallbackUrl` on Calls. On Calls it is ignored when `ApplicationSid` is set. https://www.twilio.com/docs/voice/api/call-resource
- **Error codes to fake:**
  - 11200: HTTP retrieval failure, such as a 4xx/5xx, a timeout or a missing Content-Type. https://www.twilio.com/docs/api/errors/11200
  - 11205: timeout.
  - 12200: TwiML doesn't match the schema.
  - 11215: more than 10 redirects. https://www.twilio.com/docs/voice/twiml
- **Status callback ordering:**
  - Events are `initiated`, `ringing`, `answered` and `completed`. Only `completed` is sent by default.
  - "Although events are fired in order, they are made as separate HTTP requests … there is no guarantee they will arrive in the same order." Order them by `SequenceNumber`, which starts at 0. https://www.twilio.com/docs/voice/api/call-resource
  - SMS status callbacks can also arrive out of order. https://www.twilio.com/docs/messaging/guides/track-outbound-message-status
- **Duplicates:**
  - Retries under `rc`/`rp` re-deliver the same webhook.
  - The overrides page says: "To distinguish retry attempts, use the HTTP header `I-Twilio-Idempotency-Token`". Whether it is sent on every webhook is **unconfirmed**.
  - Twilio gives no other dedupe guidance. Inference: dedupe on `CallSid`/`MessageSid` + `SequenceNumber`/status.
- **Status callback response:** return an empty `200` or `204`, or `<Response/>`.

**Failure rows the Twilio fake must emit:**

1. A bad or missing signature.
2. HTTPS with a port, signed both ways.
3. A JSON body with `bodySHA256`.
4. A connect timeout that is retried, then falls back.
5. A read timeout past 15 s (11205) that falls back.
6. A 5xx that is not retried by default, then retried under `rp=5xx`.
7. Status callbacks out of order, and repeated.
8. Unknown extra parameters.
9. Invalid TwiML (12200).

---

## Stripe

### S1. Machine-readable API definitions

- **Repo:** https://github.com/stripe/openapi (README).
  - `latest/openapi.spec3.{json,yaml}` is "Recommended. Latest GA release with v1 and v2 API endpoints".
  - `preview/` adds public-preview endpoints.
  - `openapi/` is "Legacy. v1-only", still updated every release. It holds `spec3.json`, the SDK variants and **`fixtures3.json`** (sample objects keyed by `x-resourceId`).
  - Specs are OpenAPI 3.0.0, with extensions `x-expandableFields`, `x-expansionResources` and `x-resourceId`. Use the public `spec3`, not `spec3.sdk`, which adds SDK-only annotations.
- **Pinning:**
  - Tags look like `vNNNN`. The latest is `v2603` (2026-12-01), from `gh api repos/stripe/openapi/releases/latest`.
  - At v2603, `latest/openapi.spec3.json` reports `info.version` = `2026-11-18.endive` (504 paths). The legacy `openapi/spec3.json` reports `2026-09-30.endive` (431 paths).
  - **Read `info.version` from the exact file you load.**
- **API versions:**
  - The current version is `2026-11-18.endive` (https://docs.stripe.com/api/versioning).
  - Since `2024-09-30.acacia`, monthly releases are non-breaking, and two releases a year are major: acacia → basil → clover → dahlia → endive.
  - Pin per request with the `Stripe-Version` header. Without it, curl uses the account default.
  - Pin in the SDK with `apiVersion`. Stripe tells you to set the version in code rather than rely on the account default. https://docs.stripe.com/upgrades
- **Webhook payload version:**
  - Set the endpoint's `api_version`: "Events sent to this endpoint will be generated with this Stripe Version". https://docs.stripe.com/api/webhook_endpoints/create
  - Event objects never change after creation. https://docs.stripe.com/webhooks
  - v2 event destinations fix `snapshot_api_version` when they are created. https://docs.stripe.com/upgrades
- **stripe-mock** (https://github.com/stripe/stripe-mock):
  - It validates requests against the spec, but "does not attempt to reproduce the behavior of the real Stripe API at all … responses are completely hardcoded".
  - It is **stateless**, uses only the latest API version, and has **no test-card error behaviour**. It sends no webhooks; this is an inference, since the README doesn't cover them.
  - It is maintained (v0.206.0, 2026-10). Stripe says it doesn't plan to add state and tells you to "define your own mocks".
  - It is useful as a request-shape validator, **not** as the fake provider.

### S2. Test mode and sandboxes, and what costs money

- **Sandbox transactions move no money:** "these transactions don't move funds" (https://docs.stripe.com/testing). Payments "aren't processed by card networks" (https://docs.stripe.com/sandboxes).
  - None of these pages says "no fees" outright (**unconfirmed**).
  - Non-US test cards "might be subject to a cross-border fee, even in testing environments". Inference: this is simulated on the test balance, not billed.
- **Sandboxes:**
  - You get up to 5 general sandboxes plus the legacy test-mode sandbox. General sandboxes are isolated, support v1 and v2, and can be deleted. https://docs.stripe.com/testing-use-cases
  - Stripe recommends separate sandboxes for local development and CI. https://docs.stripe.com/sandboxes
  - `stripe sandbox create` makes an anonymous sandbox with working keys, without account registration. https://docs.stripe.com/sandboxes
  - Sandboxes send no customer emails by default.
- **Test cards** (https://docs.stripe.com/testing). Prefer PaymentMethod ids in code ("use a PaymentMethod such as pm_card_visa instead of a card number").

| Case | Card | PaymentMethod |
|---|---|---|
| Success | `4242424242424242` (any future expiry and any CVC) | `pm_card_visa` |
| Generic decline | `4000000000000002` | `pm_card_visa_chargeDeclined` |
| Insufficient funds | `4000000000009995` | `pm_card_visa_chargeDeclinedInsufficientFunds` |
| Expired / bad CVC / processing error | `…0069` / `…0127` / `…0119` | `pm_card_chargeDeclined{ExpiredCard,IncorrectCvc,ProcessingError}` |
| Attaches but fails on charge | `4000000000000341` | `pm_card_chargeCustomerFail` |
| 3DS required | `4000000000003220` | `pm_card_threeDSecure2Required` |

  - "Card-level state from one test can affect later tests that use the same card."
- **Test clocks** (https://docs.stripe.com/billing/testing/test-clocks/api-advanced-usage):
  - **Size limits:** each clock holds up to 3 customers, 3 subscriptions per customer and 10 unattached quotes.
  - **Advancing:** you can advance by up to two of the shortest subscription interval, or 2 years when no subscriptions are attached. Time only moves forward.
  - **Cleanup:** clocks are deleted automatically after 30 days. Deleting a clock deletes its customers.
  - **Availability:** test clocks are sandbox-only.
  - **Events:** a clock emits `test_helpers.test_clock.advancing`, `.ready` and `.internal_failure`, plus the real subscription and invoice events as time advances.
  - **Unconfirmed:** the number of clocks per account and any cost.
- **Rate limits** (https://docs.stripe.com/rate-limits):
  - The sandbox allows **25 req/s** globally; live allows 100.
  - A 429 carries `Stripe-Rate-Limited-Reason`.
  - Stripe discourages load tests in a sandbox and recommends mocking instead.
- **Live-mode cost** matters for the $2 cap only if a check runs live (https://stripe.com/pricing):
  - Cards are 2.9% + 30c, so a $2.00 charge costs about $0.36.
  - Refunds don't return the fee.
  - Billing adds 0.7%, and a dispute costs $15.
- **Conclusion:** the Stripe real-path check runs in a **sandbox at $0**. The $2 cap is never touched unless someone uses live keys. Guard against that by refusing `sk_live_`/`rk_live_` keys (inference).

### S3. Simulating webhooks, and the signature

- **`stripe listen --forward-to <url> --events a,b`** (https://docs.stripe.com/cli/listen):
  - It prints a `whsec_` secret that "will not change between restarts". `--print-secret` prints only the secret.
  - `--latest` uses the latest API version; otherwise events use the account default.
  - It also takes `-H` headers and `--skip-verify`.
- **`stripe trigger <event>`** (https://docs.stripe.com/cli/trigger) makes **real sandbox API calls**: "all necessary API objects will be created". It is not offline.
  - Flags: `--override resource:path=value`, `--add`, `--remove`, `--skip` and `--edit`.
  - Supported events include `checkout.session.completed` and `.async_payment_*`, `payment_intent.*`, `customer.subscription.*` and `invoice.paid`/`payment_failed`/`finalized`.
  - The fixtures are JSON, listed at https://github.com/stripe/stripe-cli/tree/master/pkg/fixtures/triggers. The CLI is at v1.56.0.
- **Resending events:**
  - CLI: `stripe events resend <evt_id> [--webhook-endpoint=we_…]` works for events from the last 30 days (https://docs.stripe.com/cli/events/resend).
  - Dashboard: **Resend** works for 15 days. It doesn't cancel automatic retries (https://docs.stripe.com/webhooks).
  - Missed events: `GET /v1/events?delivery_success=false` (https://docs.stripe.com/events/manage-webhook-endpoints).
- **Stripe-Signature** (https://docs.stripe.com/webhooks#verify-manually):
  - **Header:** `t=<unix>,v1=<hex>[,v1=<hex>…][,v0=<hex>]`, plus newer unsigned debug entries (`secret=whsec_****…,destination=we_…,payload=…`).
  - **Entries:** "Your integration must accept unknown entries and must not depend on a fixed entry count or order."
  - **Schemes:** `v1` is the only valid scheme. Sandbox events also carry a fake `v0`, which "isn't valid for signature verification", so ignore it.
  - **Signed payload:** "The timestamp value (as a string); The character `.`; The actual JSON payload (that is, the unmodified HTTP request body)".
  - **HMAC:** "Compute an HMAC with the SHA-256 hash function. Use an active endpoint signing secret as the key".
  - **Encoding and key:** stripe-node computes `createHmac('sha256', secret).update(payload,'utf8').digest('hex')` with the **full `whsec_…` string** as the key (https://github.com/stripe/stripe-node/blob/master/src/crypto/NodeCryptoProvider.ts).
  - **Comparison:** compare against **every** `v1` with a constant-time compare. Then reject if `|now − t|` is outside the tolerance.
  - **Tolerance:** the SDK default is **300 s** (`DEFAULT_TOLERANCE: 300`). "Don't use a tolerance value of 0".
  - **Retries:** "we generate a new signature and timestamp for the new delivery attempt."
  - **Secret rolling:** the old secret stays active for up to 7 days, with one `v1` per secret. Accept if any `v1` is valid.
- **SDK helpers** (https://github.com/stripe/stripe-node/blob/master/src/Webhooks.ts):
  - `stripe.webhooks.constructEvent(body, sig, secret, tolerance?)` verifies a request.
  - `stripe.webhooks.generateTestHeaderString({payload, secret, timestamp?, scheme?})` builds `t=…,v1=…`. The fake should sign with it, or match it byte for byte.

### S4. Retries, duplicates, ordering and idempotency (failure rows)

- **Retries** (https://docs.stripe.com/webhooks):
  - "for up to three days with an exponential back off in live mode … We retry event deliveries created in a sandbox three times over the course of a few hours."
  - Retries stop if the endpoint is disabled or deleted.
- **What counts as failure:** any non-2xx, including **3xx redirects**, plus TLS errors and timeouts (https://docs.stripe.com/events/manage-webhook-endpoints). "Return a successful status code (2xx) before any complex logic."
  - The exact timeout value is **unconfirmed**.
  - Stripe emails when an endpoint is failing. The rule for automatic disabling is **unconfirmed**.
- **Billing coupling:** if `invoice.created` isn't acknowledged, Stripe delays finalizing invoices with automatic collection by up to 72 h. https://docs.stripe.com/billing/subscriptions/webhooks
- **Ordering:** "Stripe doesn't guarantee the delivery of events in the order that they're generated". Don't use `created`, which is in seconds, to order events. Fetch the object for its current state (https://docs.stripe.com/webhooks).
- **Duplicates:** "might occasionally receive the same event more than once", so log processed event ids. Sometimes there are "two separate Event objects"; dedupe those by `data.object.id` + `type` (https://docs.stripe.com/webhooks).
  - When thin and snapshot destinations both run, dedupe on `snapshot_event || id` (https://docs.stripe.com/events/how-events-work).
- **Retention:** the Events API keeps events for 30 days. Limit: 16 event destinations per account or sandbox (https://docs.stripe.com/events/how-events-work).
- **Idempotency on our outbound calls** (https://docs.stripe.com/api/idempotent_requests, https://docs.stripe.com/error-low-level):
  - Use the `Idempotency-Key` header on POST only, with keys of 255 characters or fewer. Keys are kept for 24 h or more.
  - "The idempotency layer compares incoming parameters to those of the original request and errors if they're not the same." The saved response is replayed, **including 500s**, marked `Idempotent-Replayed: true`.
  - A concurrent request with the same key gets a **409**; wait and retry with the same key and parameters.
  - `Stripe-Should-Retry` is a hint.
- **Thin events and v2 event destinations** (`POST /v2/core/event_destinations`, `event_payload: thin|snapshot`):
  - Thin events are unversioned and carry `related_object`. Fetch the data with `fetchRelatedObject()`.
  - The CLI forwards them with `stripe listen --all-thin`. https://docs.stripe.com/events/how-events-work

**Failure rows the Stripe fake must emit:**

1. A bad signature, and a timestamp outside 300 s.
2. Several `v1` entries, one valid, with `v0` and unknown entries.
3. The same event delivered twice.
4. Two event ids for one object and type.
5. `invoice.paid` arriving before `customer.subscription.created`.
6. A non-2xx response followed by a retry with a new `t`.
7. A 3xx response treated as failure.
8. Idempotency: a replayed key returns the stored body, a mismatched-parameter reuse errors, and an in-flight request returns 409.
9. A 429 from the sandbox rate limit.

---

## Free vs costs money

| Item | Cost | Source |
|---|---|---|
| twilio-oai, stripe/openapi, stripe-mock, Stripe CLI, Twilio CLI and plugins | Free (open source) | github.com/twilio, github.com/stripe |
| Twilio test credentials (Calls/Messages/numbers with magic numbers) | Free. No real call or SMS, **no webhooks** | twilio.com/docs/iam/test-credentials |
| Twilio trial | Free units (75 voice min, 100 SMS), verified numbers only, 30 days | twilio.com/docs/usage/tutorials/how-to-use-your-free-trial-account |
| Twilio live inbound call | $0.0085/min local, billed per minute | twilio.com/en-us/voice/pricing/us |
| Twilio live number | $1.15/month local, $2.15/month toll-free | same |
| Twilio Dev Phone | Needs an upgraded account and a spare number, so it costs money | github.com/twilio-labs/dev-phone |
| Stripe sandbox: API calls, charges, subscriptions, test clocks, `stripe trigger`/`listen`/`resend` | Free. No funds move (no explicit "no fee" statement) | docs.stripe.com/testing, /sandboxes |
| Stripe live card charge | 2.9% + 30c (about $0.36 on $2). Refunds keep the fee. Dispute $15 | stripe.com/pricing |

## Recommendation for the fakes

- **Twilio fake:** build it from `twilio_api_v2010.json` at tag `2.12.0` for the REST shapes. Hand-write the webhook parameter tables above as fixtures, since the spec has none. Sign with `twilio.validateRequest`'s algorithm.
- **Twilio real-path check:** it needs a live or trial number. The free route is a trial calling a verified number. On a paid account, one call plus one month of a number is about $1.16.
- **Stripe fake:** build it from `latest/openapi.spec3.json` plus `openapi/fixtures3.json` at tag `v2603`, pinned to `Stripe-Version: 2026-11-18.endive`. Sign with `generateTestHeaderString`. Use stripe-mock only as a request validator.
- **Stripe real-path check:** run it in a dedicated CI sandbox with `stripe trigger`, test clocks and `stripe listen`, at $0. Refuse live keys.
