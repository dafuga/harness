# @dafuga01/factory-runtime

Typed schema, validator, and Mermaid line diagram generator for `factory.json` v1 (Wayfinder map #1235).

## What is in v1

- **Schema & types (`factorySpecSchema`, `FactorySpec`):** declares a factory's context (`app`, `environment`, `actsFor`, `readableData`), budget (`maxRunUsd`, `reserveBeforeCallUsd`, `onCap`), permissions (`action`, `scope`, `limits`), optional parallel groups (`fanOut`, `concurrencyLimit`, `joinStep`), steps (`code` or `ai`), and #973's five design sections (`interface`, `states`, `flows`, `failures`, `data`).
- **Validator (`FactorySpecValidator`, `validateFactorySpec`):** enforces unknown step kinds, required AI step config (`model`, `effort`, `fallbackOrder`, `promptFile`, `tools`, `spendCap`, `timeoutMs`, `validationCheck`), AI tools referencing declared `code` steps, valid `after`/`join`/`parallelGroup` references, acyclic step graphs, permission coverage for every `outsideActions` entry, placement in `client | server | host:<name>`, and refuses Milestone 2 reserved keys with a message naming Wayfinder map #1235.
- **Mermaid line diagram (`FactoryDiagramSerializer`, `renderFactoryDiagram`):** generates a deterministic `flowchart LR` showing steps, AI models, placements, parallel subgraphs, and joins.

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
