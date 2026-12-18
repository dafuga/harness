# Phase 5 — Tracker jobs on the primary spoke

This replaces the job placement table in [the cutover guide](tracker-cloudflare-hub-cutover.md#phase-5--placement-of-hub-only-jobs). It describes an isolated rehearsal. Production activation requires a separate decision.

Cloudflare owns the journal and sync. Only `daniel-primary-mbp` can host the native jobs supervisor. With the Mac asleep, other spokes still push and pull. Mac jobs wait. A job explicitly assigned to the Worker after its own proof can continue there. The NUC never takes over.

## Prepare the rehearsal

1. Use synthetic journals, disposable node keys and fake delivery adapters. Verify the old native hub cannot start, preserve the old database and pending queues, and keep the normal legacy fence in force.
2. On the test hub configure `TRACKER_JOBS_NODE` as `daniel-primary-mbp` with its own node signing key. The hub needs the [job fence](https://github.com/dafuga/harness/issues/2162). Leave every job off until its route and ownership checks pass.
3. Keep the primary node's `role` set to `spoke`. Set `upstream.nodeScoped` to true, omit the peer link, and set `jobs` to true for all eligible jobs or to an array of job names for a subset. Other spokes omit `jobs`. Held or absent host effects keep the jobs supervisor off. Active effects still require the matching checkpoint. Do not enable live providers during rehearsal.
4. Use the test administrator's authenticated `POST /admin/job-owner` with the job, current generation and owner `mac` for `mac-supervisor` and each selected job. A local configuration alone grants nothing. Confirm the spoke has pulled through the authoritative maximum and that no second process can acquire the supervisor.

| Job                      | Native responsibility                                             |
| ------------------------ | ----------------------------------------------------------------- |
| starts                   | Due and automatic permits, launch placement and scheduling        |
| claims, landing          | Area claims and landing queue decisions                           |
| chief                    | Chief of Staff messages, digests, callbacks and outbound webhooks |
| reviews, drafts          | Ask publication and outgoing draft requests                       |
| web-push, reminders      | Browser push and reminder delivery                                |
| ignore-expiry, recurring | Expired ignores and scheduled jobs                                |
| backup                   | Native SQLite backup                                              |
| model-status             | Local routing table input                                         |
| phone-replica            | Phone replica reads and writes                                    |

Launch dispatch also needs claims. Keep these together until the Worker claim path is verified. Adapter polling and watchdog delivery retain the primary-host restriction.

## Follow a request

The originating spoke signs the method, path and exact request bytes with its node key. It sends the node header and Tracker HMAC to the hub over HTTPS. The hub checks scope and revocation. It must never redirect a signed request to a laptop. Ordinary journal operations travel by signed push and pull. The Mac reads them from its caught-up replica.

For each lease the Mac signs `POST /sync/job-fence` with the job, action, process UUID in `owner`, unique operation ID, generation, hub database ID and pull cursor. It acquires `mac-supervisor` first. A denied generation is a hint for the next compare-and-swap. Only a positive grant authorizes execution. The client renews every ten seconds and stops admitting work by the earlier of the server expiry and 30 seconds from request start. A failed renewal, disconnected link or changed database invalidates old handles. Delayed writes cannot borrow a newer grant.

The request-specific routes for permits, claims, landing and drafts must return a decision to the signed caller. For Mac-bound work the hub must dispatch a stable operation ID to the current holder and accept a result only for that job, owner and generation. The holder signs a `record` request with that operation ID and result. Retry an uncertain outcome with the same ID. Return a recorded result once and reject a conflicting replay. The fence is not a transport for arbitrary requests. Until the corresponding relay or Worker handler exists, treat missing routes, denied permits, timeouts and missing results as unavailable. Never start work on a local fallback or infer success from sync health. The Mac exposes no public sync listener. Its local job routes answer 503 without ownership.

## Transfer and reverse

Remove the selected job from the Mac's requested list, drain in-flight work and wait for expiry. Verify that a stale write is refused and that unrelated jobs renew. Reconcile any unacknowledged external delivery by its stable ID before switching. Select `worker` through the test administrator route at the current generation only after that job's isolated proof. Race both owners and check for one effect. To reverse, quiesce the Worker job, select `off`, verify the outstanding work and generation, then select `mac` and restore the requested job. Require a fresh grant after catch-up. Never restore a stale generation or promote a second data hub.

Run `bun x vitest run test/services/projects-sessions/tracker-jobs-ownership.test.ts test/services/projects-sessions/tracker-offline-due.test.ts` with the offline MOCK fixtures. Keep the fake authority aligned with B1 when changing the wire protocol. The combined rehearsal must also exercise the actual test Worker and each request path before cutover.
