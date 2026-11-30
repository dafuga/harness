---
status: planned
shippedIn: null
---

# Private X feed

Harness agents should be able to read Daniel's own X feed. The tool will expose
only account-scoped reads. Hub should show the results privately. Any future
reply needs a Tracker item and an editable Send card for Daniel's approval.

## Access routes

| Route                                                   | What it covers                                                                                                                                                                  | Requirements                                                                                                                                                                                                                                                          |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vault browser in the Harness container, Daniel's choice | The normal Following, For You and Notifications views. Bookmarks, lists and DMs would use the account's permissions.                                                            | X prohibits website scripting and requires prior written consent for scraping. Live automation needs an X-approved basis and a reviewed Vault executor that can connect the existing account. The existing X digest and its Vault dependency are tracked in `2071a8`. |
| Official X API v2 with an OAuth 2.0 PKCE user token     | Reverse-chronological Following, mentions, bookmarks, list posts and separate DM event lookup. These endpoints do not reproduce the ranked For You or full Notifications views. | Developer app, user consent and pay-per-use credits. Enterprise serves higher volumes. The applicable read scopes are `tweet.read`, `users.read`, `bookmark.read`, `list.read` and, for a separately approved DM feature, `dm.read`.                                  |

The official API lists $0.005 per post or list, $0.010 per user or DM event, and
separate prices by endpoint. At those rates, a ten-post page with ten author
expansions and one identity lookup would be about $0.16 and normally take seconds.
Initial OAuth setup may take several minutes. No API spend has been approved for
this integration.

## Mock mode

`HARNESS_X_FEED_MOCK=1` enables `/x-feed` with the Hub development server. The
page and server log label it `MOCK`. The broker definition exposes the same
Following, For You, mentions, bookmarks and list fixtures through `read_my_x_feed`, with
explicit grants such as `x:mock:following`. The service rejects use unless mock
and development mode are both enabled. The built production route keeps the
controls hidden even if the environment variable is present.

`HARNESS_X_FEED_MOCK_CASE` selects a failure fixture: `unavailable`,
`rate-limited` or `malformed`. Each fails the read with a fixed message, so a
broken reply never looks like an empty feed.

Fixtures follow the existing X digest browser reader payload shape and contain synthetic identities and
text. No personal X feed data was captured. The connector maintainer updates the
fixtures alongside the read contract when it changes. Unit coverage exercises
invalid proposals, grants, empty results and the production guard. The Hub
browser test exercises sample results and the empty list.

## Live acceptance

Not built yet: a live reader behind this contract, a host that registers
`read_my_x_feed` with real agent grants, and a stored per-owner snapshot so Hub
shows what an agent fetched. The mock page reads the fixtures itself.

Once the permitted access path and the reviewed Vault binding are available,
prove one explicit read of Following for Daniel's verified X account, report
only the receipt and count, and verify that a different Hub account cannot read
it. Keep browser recording inactive during real sign-in or feed collection.
The browser verification uses no paid API calls. If the API route is ever
chosen, verify endpoint rates and use one Following page under a $1 provider
spending cap with auto-recharge off. DM access requires separate scoping and a
private destination. No live session or credential is used by the mock.

- [X automation rules](https://help.x.com/en/rules-and-policies/x-automation)
- [X terms](https://x.com/en/tos)
- [X timelines](https://docs.x.com/x-api/posts/timelines/introduction)
- [X bookmarks](https://docs.x.com/x-api/posts/bookmarks/introduction)
- [X list posts](https://docs.x.com/x-api/lists/get-list-posts)
- [X DM lookup](https://docs.x.com/x-api/direct-messages/lookup/introduction)
- [X pricing and credits](https://docs.x.com/x-api/getting-started/pricing)
