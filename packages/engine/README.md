# @harness/engine

This local TypeScript library provides the shared engine for Hub and other Harness projects. Harness supplies its own catalog, credentials, page definitions, UI components, database drivers and factory modules. The engine does not import the Hub or read a project directory on startup.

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
| `@harness/engine/database` | Record access, D1, SQLite and PostgreSQL drivers, schema generation and post-commit factory dispatch              |
| `@harness/engine/design`   | Find typed Svelte props and slots, resolve layouts, report missing and ambiguous contracts                        |
| `@harness/engine/compiler` | Compile a virtual Svelte tree for browsers or SSR                                                                 |
| `@harness/engine/runtime`  | Observable store, operation graph, revision checks and replay journal                                             |

For a small consumer, run `bun packages/engine/test/consumer.ts` from the Harness checkout. It copies this package to a temporary app, links only its declared dependencies, creates a Book component and server-renders a query result.

The Hub migration candidate uses the [page and database commands](#hub-migration-branch). The standalone examples below use mock data. Their test database options are independent of the worker's D1 binding.

## Local Harness example

Run the command from the migration branch with `bun src/cli/index.ts` in place of the installed `harness` binary.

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

In this checkout, bare `harness test` and the Hub package test command select the same engine batch as `harness test HubPages`. Run plan and build first. The separate repository command `harness test units` can also select legacy test files. The optional database checks exercise a fixed Plans contract and request modes using disposable test databases. Use `bun scripts/DesignFactory.databaseServer.ts sqlite` to serve the selected Plans build on loopback with a mock owner.

The local example uses trusted plans. The host must supply the authenticated principal and its grants. The mock owner, boolean preference rules and test database drivers are examples. Never install a browser-supplied plan or use these fixtures for live data.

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
harness test HubPages
```

Planning runs up to three workers and records the selected component files, operation names, route templates, server factories and access policy. Specific routes take priority over a gateway. If a method has no unambiguous handler, planning fails. Build checks every input against the saved plans before running one Hub compilation. Register a distinct composition only after verifying its props and behavior. The planner requires a unique directly imported implementation. Standalone design previews retain their fixtures.

The hosted workspace uses its existing Svelte screens and service handlers. Its JSON governs page data and operations. Authentication exchanges, linked-device sessions, native Vault operations and static assets retain their specialized transports. The migration keeps other clients and the original service routes available.

## Factory contracts

Import `testFactories` and `flowAdapter` from `@harness/engine/testing`. A project registers trusted, offline operations by name. Supply a JSON array of factories, each with a name and a nonempty tests array. Each case requires a name, actor (`as`), input, and either an exact output or a domain error code under `expect`. Omitted writes, triggers, modules and requests must be empty. Every list is ordered and duplicates count.

The example contracts live in `scripts/factoryContractsSpike.json`. Plan copies the approved scenarios to the page plan. Build checks them against the source, and `harness test Plans` runs them and saves `factory-tests.json`. After changing expected behavior, update the JSON and run Plan and Build again. The receipt reports the mismatched categories without copying payloads.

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

## Hub migration branch

Run the checkout's commands with `bun src/cli/index.ts` in place of `harness` until the candidate is installed. Review the preview before adding `--apply`. The commands edit project JSON only. Commit reviewed changes before Plan pins the inputs.

- `harness plan configure SettingsPage --json` shows the entry, current permissions and available operations. A page operation is a name for a server request. The registry fixes the route, method and accepted arguments. Use `--bind` with an existing service and grant it in the same update.
- `harness plan database tasks.status --read owner --write role.editor --on added,changed,deleted --factory HomeServerFactory` plans a scalar field and events. First use requires both permissions. Adding a value, changing it and removing it are distinct. JSON null counts as a value. A missing key counts as absent. Run `harness plan database --account example --roles editor` to plan that role for an account. Roles from the browser are never accepted.
- `harness plan configure TasksPage --records read.tasks.status,write.tasks.status` limits which fields the page can use. `--user example --records read.tasks.status` further limits that account. Account overrides are complete allowlists. Omitted pages are denied. The Hub currently confines records to the signed-in account. Only the host can pass a different owner and verified roles to the engine.
- `harness plan page HubPages --target engine --no-publish --json` plans all entries with three workers. `harness build page HubPages --target engine --no-publish --json` checks those plans and factory registration, writes D1 migration SQL alongside the local build receipt and compiles one Hub worker. Neither command applies migrations or deploys.

### Runtime

The server reads the session and the page projection through the same Hub endpoint used by the browser. It checks the actor and page before sending initial HTML and Svelte hydration data. Anonymous requests receive the sign-in view. The response is private and cannot be cached. Project details, live updates and device connections can still load in the browser.

The host imports `@harness/engine/database`. Use `d1Records(binding, plan, factories)` for D1 or `asyncRecords(driver, plan, factories)` with `sqliteDriver` or `postgresDriver`. Run `migrate()` once for a reviewed database plan using a dedicated connection. This owns the engine record table and trigger definitions. It never watches unrelated app tables. Direct driver methods are privileged. Page traffic uses `recordEndpoint` with page grants and a verified account. GET and POST use `/api/hub-home?page=tasks&collection=tasks&id=example`. A POST carries `revision`, `changes` and optional `unset` field names. Use a null revision to create. Stale revisions return HTTP 409.

A database trigger queues each event in the same transaction as its write. The adapter drains committed events after its writes. Call `dispatch()` from a scheduled server job for retries and changes written outside the adapter. Delivery is at least once. Deduplicate side effects by event ID. HTTP 202 means the record committed with delivery pending. Drain outstanding events before retiring a binding. The registered Hub callback asks the relay to refresh Home for the account named in the record key. Missing or unsuccessful relay responses leave the event leased for up to a minute, then eligible for retry. Other accounts can continue. The scheduled-only Worker in `packages/hub/wrangler.records.jsonc` drains up to 15 events per minute. Configure it separately with the same D1 and ACCOUNT_SYNC bindings as Pages before enabling triggers. Its checked-in bindings are local placeholders. Other apps supply their own trusted registry. The shipped Hub database plan starts empty. No production data or existing app tables are migrated.

### Local verification

Run `harness test HubPages` after the batch build. The command verifies the consumer package and factory tester, checks the page and field policies in isolated files, and tests record events against local D1. The engine rejects a different revision, modified output or a stale plan. For a single page build, use `harness test PlansPage --target engine` to check the build and shared server behavior. Browser captures run on the complete batch.

For a separate database driver check on a host with PostgreSQL installed, `bun scripts/TestFactory.recordEventsTest.ts` uses SQLite in memory and a temporary PostgreSQL cluster.

- `designs/built-states.json` supplies rendered examples, fixture names, required and forbidden text, counts and ordering. Callbacks and slot implementations stay in the trusted host.
- `designs/page-access.json` and `designs/page-operations.json` generate signed-in and guest forwarding cases. The downstream transport is simulated. The separate server checks use the built SvelteKit server, local D1 and temporary accounts to exercise data isolation and browser hydration.
- `designs/hub-checks.json` declares the pages to capture, expected data sources and embedded project actions. The picture runner requires the page set to match the registry, which prevents a new page from silently missing coverage. It exercises the compiled Hub with local fixtures in one Chromium worker.

The command prints the picture directory under `.cache/harness/rbscd6/workspace/pictures/`. The manifest records the commit and digest of each PNG. Captures are review candidates. A successful run verifies that the checks passed and the pictures were generated. It does not approve a visual change.

## Pages assembled from JSON

See `designs/page-views/quiethours.json` for QuietHoursPage. At `/?page=quiethours` the Hub resolves
the signed-in owner, reads the permitted operation, and hands only the selected values to
the generated Svelte view. The same template hydrates in the browser. A local switch shows
the schedule. The other switch sends three scalar values through the shared endpoint and
reloads the saved schedule. The existing Settings screen uses the same engine for its write.

1. Add `designs/page-views/<page key>.json` with a unique name. Bind an existing component's
   props and slots to `copy`, `local`, `data` and `actions`. The layout is a tree of existing
   components. The planner resolves the component inventory, including renames and merges.
2. Grant the page explicit `read`, `queries` and `write` lists in `designs/page-access.json`.
   User overrides can narrow them. A query names a registered GET operation and maps
   local output names to response paths. A POST action maps body paths to scalar event
   fields or selected data. Local state cannot be named as an outbound source.
3. For account records declare permissions and triggers in `designs/database.json` and
   grant `read.collection.field` and `write.collection.field` on the page. A source such as
   `"records":{"task":{"collection":"tasks","id":"one","fields":{"done":"done"}}}`
   accepts an action such as `"check":{"record":"task","changes":{"done":"event"}}`.
   The engine reads the revision, rejects stale writes, runs registered database triggers
   and reloads the permitted fields. Apply the generated schema before using new fields.
4. Declare browser expectations in `designs/hub-checks.json`. Commit the inputs, then run
   `harness plan page HubPages --target engine --no-publish`,
   `harness build page HubPages --target engine --no-publish` and `harness test`.

Other hosts can import `@harness/engine/page-views` to parse the catalog, check bindings,
load data and run actions with their own transport. Keep user policy and identity on the
server. Only issued queries and explicitly selected fields belong in a rendered view.
A file without a layout lends its actions to an existing custom page. Host-specific
components, custom services and new factory modules still require implementations.

### Pages inside the workspace

`designs/page-views/<page>.json` holds one page. A file with `"host": "workspace"` is shown inside the signed-in Hub, in place of the hand-written page with the same id. `settings.json` is the complete example. Its Svelte host, `HubBuiltSettings.svelte`, only connects code modules.

| Field     | What it holds                                                                             |
| --------- | ----------------------------------------------------------------------------------------- |
| `styles`  | Stylesheets under `packages/reports/src/lib/styles`                                       |
| `copy`    | Every word on the page, and fixed choices                                                 |
| `local`   | View state such as an open dialog. It never leaves the browser                            |
| `forms`   | What a person types. Only named fields of a form can be sent                              |
| `modules` | Registered code this page uses, from `designs/page-modules.json`                          |
| `queries` | Granted GET operations, fixed `args`, the fields to keep, and a `fallback` per error code |
| `values`  | Computed values. One may read only the values above it                                    |
| `actions` | Everything the page can do                                                                |
| `layout`  | A tree of catalog components                                                              |

A property takes a source path or one rule. Sources are `copy.x`, `local.x`, `form.f.x`, `data.query.field`, `status.query` (`loading`, `ready` or `failed`), `modules.m.x`, `values.x`, `actions.x`, `page.busy`, `page.failure` and the names of the enclosing rows.

| Rule                                                        | Result                                                          |
| ----------------------------------------------------------- | --------------------------------------------------------------- |
| `{ "literal": … }`                                          | A fixed technical value. Words belong in `copy`                 |
| `{ "text": "Last seen {device.at\|dayTime}" }`              | Text with sources filled in. An unreadable date leaves it blank |
| `{ "first": [{ "when": …, "then": … }], "otherwise": … }`   | The first rule that holds                                       |
| `{ "if": condition }`                                       | True or false                                                   |
| `{ "count": "data.q.rows", "where": { "online": true } }`   | How many rows match                                             |
| `{ "list": …, "as": { "value": "id" }, "unique": "value" }` | Rows reshaped for a picker                                      |
| `{ "choose": saved, "from": options }`                      | The saved option, or the first when it is gone                  |
| `{ "action": "remove", "with": { "id": "device.id" } }`     | An action with arguments                                        |

A condition is a source, or `not`, `all`, `any`, `empty` or `is`. Use one in `when` on a layout node or an action. An action whose `when` does not hold is absent, so a component shows its own disabled state.

| Action                                                                       | Effect                                                                |
| ---------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `{ "local": "open", "to": { "literal": true } }`                             | Sets view state. Without `to` it takes the event                      |
| `{ "form": "note.title" }`, `{ "reset": "note" }`                            | Fills or clears a form                                                |
| `{ "operation": …, "body": …, "refresh": ["notes"], "reply": "push.adopt" }` | Sends named scalars, reads queries again, hands the reply to a module |
| `{ "call": "push.turnOn", "with": … }`                                       | Calls a module, straight from the tap                                 |
| `{ "navigate": "computers" }`                                                | Opens another page                                                    |

Every action also takes `failure`, the sentence shown in `page.failure`, and `then`, the actions that follow when it worked. Requests and calls with a `failure` take turns. A repeated row names itself: `"each": { "from": "data.devices.rows", "key": "id", "as": "device" }`. A dialog is a `PageDialog` with a `when`.

Planning refuses unknown names, missing arguments, missing grants, later values, and local state or copy in a request. No rule is ever emitted as code. The server still checks the session and the grant on every request.

A module is trusted code for what JSON must not do: browser permissions, storage on the device, signing out, live streams, services. Register what it `reads`, what it `calls`, and the grants it `needs`. Reuse one before adding one. If the format lacks something a page needs, extend `pageValues.ts` or `workspaceViews.ts` with a test in `packages/hub/test/components/page-format.test.ts`.
