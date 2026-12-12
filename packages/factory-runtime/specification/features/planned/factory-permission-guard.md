# Factory permission guard

A step can request an outside action only through its current invocation. The host binds the
target, scope, read-only status, price and implementation. An AI tool must be a named code
step on that model's tool list. The effective step must declare the action.

## Acceptance criteria

- Match the design permission and a fresh app grant for the factory, environment, principal,
  action, scope and target. Revocation affects the next request, even within one step.
- Atomically enforce both sets of limits across runners before dispatch. Include per-run,
  UTC hour and day counts, cumulative spend, read-only and the factory budget.
- Record time, factory, step, action, target, grant, verdict, reason and cost before dispatch.
  Refuse on missing configuration, stale invocation, adapter failure or audit failure.
- Mock requests use no provider or grant and leave zero-cost MOCK entries.
- Prove denials, concurrency, revocation, tool boundaries and audit with offline adapters.
  Exercise the package and affected checks through the coordinated host queue.
