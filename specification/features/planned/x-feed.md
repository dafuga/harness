---
status: planned
shippedIn: null
---

# Private X feed

Harness agents read Daniel's own X feed through a strictly read-only CLI
(`harness x feed`) and agent broker tool (`read_my_x_feed`), with no Hub page.
Agents may read `following`, `forYou`, and `mentions` (with the schema
extensible to `bookmarks` and custom `list` feeds later; DMs are out of scope).
Any future outbound X action requires a separate Tracker item and an editable
Send card for Daniel's explicit approval.

## Access routes

| Route                                                   | What it covers                                                                    | Requirements                                                                                                                                                                |
| ------------------------------------------------------- | --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vault browser in the Harness container, Daniel's choice | Headless persistent profile for `following`, `forYou`, and `mentions`             | Strictly read-only DOM extraction; immediate abort + 60-minute backoff on `signed-out`, `site-check`, or `rate-limited`. Shared with `harness x-digest` (`#1108`, `#1109`). |
| Official X API v2 with an OAuth 2.0 PKCE user token     | Reverse-chronological Following, mentions, bookmarks, and list posts (no For You) | Developer app, user consent, and pay-per-use credits ($0.005/post, $0.010/user; ~$0.16 per 10-post page). Not approved; no API spend is authorized.                         |

## Mock mode

`HARNESS_X_FEED_MOCK=1` enables deterministic, network-free reads for `harness x
feed` and `read_my_x_feed` in development and test builds. Output and logs mark
mocked reads with `MOCK` (`mock: true` in JSON output and `MOCK X feed enabled`
on stderr/info). `XFeedService` refuses mock mode unless development mode is
active and `HARNESS_X_FEED_MOCK=1` is set; production builds reject mock mode
with an explicit error.

`HARNESS_X_FEED_MOCK_CASE` selects a fixture: `ok`, `unavailable`,
`rate-limited`, `malformed`, `signed-out`, or `site-check`. Every failure fixture
rejects with a structured error rather than returning an empty feed.

Fixtures follow the `XFeedReaderService` / `parseXPosts` payload shape and use
synthetic identities and text, including timestamps (`ISO-8601` UTC or `'not
recorded'`) and engagement counts (`number` or `'not recorded'`, never
fabricating `0` when absent). Whenever X's DOM extraction in `xPageScripts.ts`
changes, update `mockXFeed.ts` and `parseXPosts.ts` together in the same PR.

## Caching, safety caps, and live acceptance

Not built yet in the mock slice (`#1111`): private local caching (`0600` under
`~/.harness/x-feed/`, 20-minute TTL, `--fresh` subject to a 15-minute minimum
cooldown and single-flight lock), live Vault-authenticated headless browser
execution (`max 1` pass per 15 minutes, `40` posts / `15` scrolls per feed with
jittered pauses), and re-pointing `harness x-digest collect` onto the shared
cached adapter.

Once the live adapter and Vault binding are wired on `daniel-primary-mbp`, live
acceptance runs one bounded read pass (`$0` API spend, no screen takeover, no
write actions) and reports only receipt metadata and post counts without logging
credentials, cookies, or private feed bodies.

- [X automation rules](https://help.x.com/en/rules-and-policies/x-automation)
- [X terms](https://x.com/en/tos)
- [X timelines](https://docs.x.com/x-api/posts/timelines/introduction)
- [X bookmarks](https://docs.x.com/x-api/posts/bookmarks/introduction)
- [X list posts](https://docs.x.com/x-api/lists/get-list-posts)
- [X DM lookup](https://docs.x.com/x-api/direct-messages/lookup/introduction)
- [X pricing and credits](https://docs.x.com/x-api/getting-started/pricing)
