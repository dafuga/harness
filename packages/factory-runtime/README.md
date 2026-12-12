# @dafuga01/factory-runtime

Typed schema, validator, Mermaid line diagram generator and in-process line runner for `factory.json` v1 (Wayfinder map #1235).

## What is in v1

- **Schema & types (`factorySpecSchema`, `FactorySpec`):** declares a factory's context (`app`, `environment`, `actsFor`, `readableData`), budget (`maxRunUsd`, `reserveBeforeCallUsd`, `onCap`), permissions (`action`, `scope`, `limits`), optional parallel groups (`fanOut`, `concurrencyLimit`, `joinStep`), steps (`code` or `ai`), and #973's five design sections (`interface`, `states`, `flows`, `failures`, `data`).
- **Validator (`FactorySpecValidator`, `validateFactorySpec`):** enforces unknown step kinds, required AI step config (`model`, `effort`, `fallbackOrder`, `promptFile`, `tools`, `spendCap`, `timeoutMs`, `validationCheck`), AI tools referencing declared `code` steps, valid `after`/`join`/`parallelGroup` references, acyclic step graphs, permission coverage for every `outsideActions` entry, placement in `client | server | host:<name>`, and refuses Milestone 2 reserved keys with a message naming Wayfinder map #1235.
- **Mermaid line diagram (`FactoryDiagramSerializer`, `renderFactoryDiagram`):** generates a deterministic `flowchart LR` showing steps, AI models, placements, parallel subgraphs, and joins.

## Running a line (`FactoryLineRunner`)

The runner runs a validated `factory.json` in-process. An app (or the Harness CLI) imports it; there is no separate service.

```ts
import { FactoryLineRunner, MemoryFactoryReceiptStore } from '@dafuga01/factory-runtime';

const runner = new FactoryLineRunner({
	spec, // a FactorySpec that passed validateFactorySpec
	steps: { checkEligibility: async ({ inputs }) => ({ output: { eligible: true } }) },
	receipts: new MemoryFactoryReceiptStore() // or the app's own durable FactoryReceiptStore
});
const run = runner.start({ runId: 'call-42', inputs: { recipientId: 'sample' } });
run.deliver('answered', payload); // a webhook; events may arrive before the step waits for them
const result = await run.result; // { status, data, receipts, spentUsd, error? }
```

- **Order and data:** a step starts when its `after`, `join` and (for a group's `joinStep`) group members settle. It reads its declared `inputs` from the run data and writes its declared `outputs` back.
- **Fan-out:** steps in a `static` group run together; a step in a `runtime` group runs one branch per item of the list in its first input. Either way at most `concurrencyLimit` branches of the group run at once. The join sees every branch in `branches`.
- **Failure policy:** `stop` (default) cancels running siblings and skips the rest; `continue` hands dependents the branch marked failed; `retry:N` tries N more times, then stops. `retries.maxAttempts` and `backoffMs` also apply. Guard and budget refusals are never retried.
- **Fix loops:** `fixLoop.maxRounds` reruns the step with the feedback of the named exit check (`checks` option) until it accepts.
- **Timeouts:** an AI step's `ai.timeoutMs`, or `stepTimeoutMs[stepId]` for any step. The step's `signal` aborts on timeout or stop.
- **Spend:** an AI step reserves `budget.reserveBeforeCallUsd` before each call; a reservation that would pass `maxRunUsd` is refused. The step's returned `costUsd` is settled after.
- **Receipts and resume:** each branch writes a receipt (inputs hash, output, cost, attempts, times, result). Starting the same `runId` again reuses passed receipts whose inputs hash still matches, so finished steps are not called again.
- **Clock:** pass `clock` (`now`, `sleep`) to drive time in tests.
- **Outside actions:** the optional `guard.enter` hook can veto a step attempt. Its return value cannot inject an adapter. Steps use only `await actions.request({ action, target, input })`. An AI tool request also names its `tool`, a declared code step whose `outsideActions` must include the action.

### Permission adapters

Set `FactoryLineRunnerOptions.permissions` on the host. Bind each action and target to a trusted adapter with a fixed scope, maximum price in USD and read-only status. Its implementation must enforce that binding, including when interpreting input. Do not pass providers in step inputs, closures or outputs. This capability boundary does not sandbox arbitrary JavaScript.

- `grants.read` reads current app consent per request. Match the app, principal, environment, factory, action, scope and target. Revoking a grant affects the next request.
- `counter.consume` must atomically check and charge the stricter design and grant limits. Count across targets within one permission scope. Run limits use the run ID, hour and day use UTC, and spend accumulates across runs. Keep reservations on dispatch failure. The memory implementations are offline fixtures only, with prices in whole microdollars.
- `audit` must durably record each decision before dispatch. The run handle also exposes `actionAudit` for inspection, including refusals without a configured provider. An allow records permission to attempt the action, not provider success. An audit failure prevents dispatch.
- The host sets `spec.context.environment`. Only use `mock` for offline runs. It records `MOCK` decisions with zero cost and returns no provider result. No grant, counter or external adapter is called. Edit `test/support/factory-line/permissionFixture.ts` for offline scenarios.
- Guarded costs count toward the factory budget and branch receipt, even if a later request fails. Report only additional costs in the step outcome.

## Depending on this package from an external app (e.g. Nudge)

`dafuga/harness` is public, so an external app can depend on `@dafuga01/factory-runtime` **without publishing to npm or storing any registry secret**.

### Recommended: git-pinned subtree tag

Cut a standalone tag for `packages/factory-runtime` whenever a runtime change is ready for Nudge:

```bash
COMMIT=$(git subtree split --prefix=packages/factory-runtime main)
git tag -a factory-runtime-v0.1.0 "$COMMIT" -m "factory-runtime v0.1.0"
git push origin factory-runtime-v0.1.0
```

Then pin that exact tag in the consuming app's `package.json`:

```json
{
	"dependencies": {
		"@dafuga01/factory-runtime": "github:dafuga/harness#factory-runtime-v0.1.0"
	}
}
```

Because the tag points directly to the `packages/factory-runtime` tree (whose `package.json` is at the root of that commit), `bun install` and `npm install` resolve it directly over public HTTPS with no registry and no secret.

### Local development against a sibling checkout

While iterating locally across Harness and Nudge, point to the local workspace directory:

```json
{
	"dependencies": {
		"@dafuga01/factory-runtime": "file:../harness/packages/factory-runtime"
	}
}
```

## Checks

```bash
HARNESS_CLI_PATH=../../src/index.ts bun run --cwd packages/factory-runtime check
```

### Placement contract (#1256)

The existing `steps` and `callFactory` wiring serves server steps by default. An explicit
`placements` list replaces that default. Every placement must match exactly before
the runner can start, including hosts on branches that might reuse a receipt.
Bind a client implementation with `clientPlacement(fn)` and a server implementation
with `serverPlacement(runId => fn)`. Use the call ID as the run ID for keyed objects.
Each factory run binds once per placement, sharing state across steps in that run.

For `hostPlacement(name, transport)`, the application supplies a trusted lease wrapper
and SSH transport. Hold the lease until SSH settles, propagate cancellation, and return
a receipt matching the run, branch and attempt. The remote worker receives data only,
never local action capabilities. It must enforce its own permission boundary. The runner
retains admission, retries, accounting and durable branch receipts. No local fallback.

### Scripted AI replay (#1255)

For local server steps, set the factory context to `mock`, use
`mock.mode = "scripted-replay"` and name a `mock.fixture` on each AI step.
Pass `scriptedAi` to `FactoryLineRunner` with the selected `scenario`, a
`fixtures` map of parsed JSON, approved `prompts` keyed by prompt file and a
`log` sink. Register each validation function by name in `checks`. Keep code
handlers local and inert. Replay rejects explicit placements and live contexts.

Follow [the conversation fixture](fixtures/sample-mom-conversation.json) and
[runner examples](test/factory-ai.test.ts). Each case has one turn per attempted
model in ladder order. Supply its model, simulated USD cost, optional delay and
ordered tool requests, then an output object or an error. Use a fresh run ID for
each case to avoid resuming a previous receipt. Model failures use the next rung.
A refused tool stops replay. MOCK log events carry accepted calls for
`judgeFactoryAi`. The guard records refusals in the run's action audit.

The fixture owner should refresh the three synthetic cases whenever prompts,
tools or reply shapes change. Replay never loads a provider or reads credentials.
