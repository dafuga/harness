# @harness/engine

This local TypeScript library contains the shared parts of the composition experiment. Harness supplies its own catalog, credentials, page definitions, UI components, database drivers and factory modules. The engine does not import the Hub or read a project directory on startup.

A Bun project can link the package with a local file dependency. Link the existing factory runtime package as well and supply the peer versions in package.json.

```json
{
	"dependencies": {
		"@harness/engine": "file:../harness/packages/engine",
		"@dafuga01/factory-runtime": "file:../harness/packages/factory-runtime"
	}
}
```

| Import                     | Responsibility                                                                                                    |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `@harness/engine`          | Component composition, field selection, permission checks, request payloads, factory selection, database adapters |
| `@harness/engine/design`   | Find typed Svelte props and slots, resolve layouts, report missing and ambiguous contracts                        |
| `@harness/engine/compiler` | Compile a virtual Svelte tree for browsers or SSR                                                                 |
| `@harness/engine/runtime`  | Observable store, operation graph, revision checks and replay journal                                             |

For a small consumer, run `bun packages/engine/test/consumer.ts` from the Harness checkout. It copies this package to a temporary app, links only its declared dependencies, creates a Book component and server-renders a query result.

## Local Harness example

Run the command from the experiment checkout with `bun src/cli/index.ts` in place of the installed `harness` binary.

```sh
harness design compose Plans --screenshots
harness plan compose Plans
harness build compose Plans
harness test Plans --database both

harness design compose ReleaseReviews --reference Platforms Plans Projects --layout ReviewGrid
harness plan compose ReleaseReviews
harness build compose ReleaseReviews
harness test ReleaseReviews
```

Design saves a mock page. Plan selects data and wiring and writes JSON under `.cache/harness/rbscd6`. For Plans, open `review.html#plan`, configure a button, and export the JSON. Use `harness build compose Plans --plan <file>` with the export. The page references the layout by name and the catalog definition by repository path. The local factory search report is separate from the source factory definition. New list and grid examples stay on the client until their backend contracts are defined.

Bare `harness test` runs affected units and then tests local built pages if the unit run succeeds. The explicit `harness test units` path remains available. The optional database checks exercise a fixed Plans contract and request modes using disposable test databases. Use `bun scripts/databaseSpikeServer.ts sqlite` to serve the selected Plans build on loopback with a mock owner.

This experiment uses trusted local plans. The host must supply the authenticated principal and its grants. The mock owner, boolean preference rules and test database drivers are examples. Never install a browser-supplied plan or use these fixtures for live data.

## Workspace reads

Declare allowed data in `designs/page-access.json` during planning. Each page names snapshot fields in `read`, named GET operations in `queries`, and named mutations in `write`. Empty arrays grant nothing. Register each operation in `designs/page-operations.json` with its method, service route and permitted query parameters. The server reconstructs a same-origin request and applies the existing service checks. Use the session resolved by the server to identify the reader. Never accept a user, owner or field list from the browser.

The host compiles the policy with `pageAccess` from `@harness/engine/page-access` and a fixed source registry. An unknown page is denied. A user without an override has the page defaults within their existing access. A user entry is a complete allowlist, so this example grants only the Plans source on the Plans page to an otherwise eligible account.

```json
{ "users": { "example-account": { "plans": ["plans"] } } }
```

Hub requests the workspace snapshot with `GET /api/hub-home?page=plans`. The server checks ownership and projects the response. The Plans collection selects its row fields and required permissions from `designs/engine-pages/plans.json`. No page factory runs to read a collection. On Home and Projects, the same endpoint supports `resource=projectList` and `resource=projectSnapshot&projectId=…` through the existing collaboration service. Project membership still applies.

Plan and build the integrated example with `harness plan page PlansPage --target engine --no-publish` and `harness build page PlansPage --target engine --no-publish`. Use the batch target for all registered screens, including embedded project views.

```sh
harness plan page HubPages --target engine --no-publish --json
harness build page HubPages --target engine --no-publish --json
```

Planning runs up to three workers and records the selected component files, operation names and access policy. Build checks every input against the saved plans before running one Hub compilation. Register a distinct composition only after verifying its props and behavior. The planner requires a unique directly imported implementation. Standalone design previews retain their fixtures.

The hosted workspace uses its existing Svelte screens and service handlers. Its JSON governs page data and operations. Authentication exchanges, linked-device sessions, native Vault operations and static assets retain their specialized transports. This experiment leaves other clients and the original service routes available.

## Factory contracts

Import `testFactories` and `flowAdapter` from `@harness/engine/testing`. A project registers trusted, offline operations by name. Supply a JSON array of factories, each with a name and a nonempty tests array. Each case requires a name, actor (`as`), input, and either an exact output or a domain error code under `expect`. Omitted writes, triggers, modules and requests must be empty. Every list is ordered and duplicates count.

The spike keeps its examples in `scripts/factoryContractsSpike.json`. Plan copies the approved scenarios to the page plan. Build checks them against the source, and `harness test Plans` runs them and saves `factory-tests.json`. After changing expected behavior, update the JSON and run Plan and Build again. The receipt reports the mismatched categories without copying payloads.

The host supplies a fresh fixture and routes operations through the recorder. The recorder observes injected effects and does not sandbox arbitrary code. The engine checks Plans as a query. The preference adapter runs the actual binding and separate mock scenarios for alternative data destinations.

## Component pictures

The page plan's `pageChecks` contains the viewport, interactions, assertions and named component states. The host supplies a trusted built page and a pixel comparator. The engine writes each image to `pictures/<component>-<state>-<width>x<height>.png` alongside the build. A reference is an independent PNG of the same name under `references/`. There is no test file per component or state.

Use `capture` to collect a new state. Without a reference the result is `unreviewed`. With an existing reference, both modes compare the pixels exactly. Use `compare` to require a reference. Missing required images and pixel differences fail the check. Neither mode writes to the reference directory.

## Component decisions for agents

Search the catalog before creating a component. Run `harness design components Card --json` and read the props, required fields, slots, former names and known Svelte consumers. Reuse an existing component whenever it already supports the interaction.

- Use `harness design rename OldCard RecordCard --json` when the role has a better name and still needs the same implementation.
- Use `harness design merge OldCard RecordCard --json` when both components exist and the second should handle both roles. Check states, event semantics, accessibility and ownership. Matching prop names and declared types alone cannot establish equivalent behavior.
- Review the affected compositions and the surviving source. If the change is intended, repeat the command with `--apply`. Ambiguous names, incompatible props or slots, and new required inputs block the operation. Resolve missing behavior in a shared variant before merging.
- Commit the reviewed `designs/components.json` with the project. The catalog resolves former roles to the current implementation on each composition. Re-run `harness design compose <page>` with the original options, then `harness plan compose <page>`, `harness build compose <page>` and `harness test <page>`. Verify the result in each affected state.

These commands change the design catalog. Cached pages can only tell you about designs present in that checkout. The commands leave Svelte files, handwritten imports, fixed Hub migration adapters and deployed pages alone. To undo a change, revert its catalog edit and recompose the affected pages.
