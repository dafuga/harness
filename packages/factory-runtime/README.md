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
- **Guard hook:** every attempt calls `guard.enter(...)` first; only the actions it hands back reach the step. The default `openFactoryStepGuard` allows everything until the permission guard (#1254) plugs in.
- **Clock:** pass `clock` (`now`, `sleep`) to drive time in tests.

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
