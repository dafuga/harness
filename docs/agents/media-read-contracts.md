# Reusable X and YouTube Read Contracts

Shared, product-neutral read contracts for apps, agents, and CLI tools (`contractVersion: 1`).

## Source files

- Types and limits: `src/core/agents-providers/mediaReadContracts.types.ts`
- Scoped broker: `src/services/agents-providers/MediaReadBrokerService.ts`

## Security and isolation boundaries

- Every call supplies a `MediaReadScope`: `{ appId, userId, accountId, provider, operation }`.
- Missing identity fields or mismatched `(provider, operation)` return `code: 'missing-identity'`; the broker never falls back to a default host identity.
- Account ownership is verified per `(userId, accountId, provider)`; supplying another user's account returns `code: 'account-mismatch'`.
- Grants, caches, single-flight locks, cooldowns, and revocations are keyed by the full 5-tuple scope. Revoking a grant immediately evicts all cached entries for that scope.
- Apps and agents receive normalized typed data and explicit `MediaReadFailure` codes (`denied`, `revoked`, `account-mismatch`, `missing-identity`, `throttled`, `signed-out`, `site-check`, `consent-required`, `unavailable`, `malformed`, `not-found`, `captions-unavailable`) — never browser state or credentials.

## Provider limits

- **X (`X_READ_LIMITS`)**: `maxPageSize: 50`, `cacheTtlMs: 300_000` (5 min), `minCooldownMs: 60_000` (1 min), `maxConcurrentPerScope: 1`.
- **YouTube (`YOUTUBE_READ_LIMITS`)**: `maxPageSize: 30`, `cacheTtlMs: 600_000` (10 min), `minCooldownMs: 30_000` (30 s), `maxConcurrentPerScope: 1`.

## Versioning and migration

- `MEDIA_READ_CONTRACT_VERSION` is `1` and is returned in every `provenance.contractVersion`.
- Additive optional fields stay on v1. Breaking changes to request/response fields or failure codes bump `MEDIA_READ_CONTRACT_VERSION` to `2` and keep v1 adapters supported during the migration window.
- **Migrating X callers**: Existing `XFeedService` and `XFeedReaderService` remain intact for current CLI and digest callers. New app and agent consumers wrap the X reader behind `XFeedReadAdapter` and call `MediaReadBrokerService.readXFeed(scope, request)` so grants, caching, and throttling apply uniformly.
