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

Run these commands with the installed `harness` CLI.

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

The host compiles the policy with `pageAccess` from `@harness/engine/page-access`. Store assignments in the application's account or membership store. Resolve roles from the verified session for each request and scope them to the relevant workspace. The role names and permissions belong in project JSON. This example uses two roles and the registered Settings operations.

```json
{
  "version": 1,
  "default": "deny",
  "pages": {
    "settings": { "read": [], "queries": ["devices"], "write": ["changeDevices"] }
  },
  "roles": {
    "viewer": { "settings": ["devices"] },
    "editor": { "settings": ["devices", "changeDevices"] }
  }
}
```

The engine combines the permissions of verified roles within each page's limits. Unmatched roles and pages receive no access. A role with `"all"` inherits the page limits, including future additions. Hub supplies either `owner` or `signedIn` from the verified session and configured workspace owner. Both retain the old page limits and each service still checks ownership and project membership. Other projects can resolve roles like `editor` from their own database. Before upgrading, move any assignments out of the old page `users` and database `roles` maps. Validation rejects those maps.

The `execution` section of `designs/page-operations.json` limits named requests by platform. In this example only an editor on desktop can change devices.

```json
{
  "execution": {
    "endpoint": "/api/hub-home",
    "platforms": { "web": ["devices"], "desktop": ["devices", "changeDevices"] }
  }
}
```

The server adapter passed to `pageGateway` verifies the platform. Adding a platform name requires a trusted way to recognize it. Hub currently accepts web sessions for page operations, including server rendering. Native publishing has its own path through the Home factory. A native token alone does not distinguish macOS from iOS. Keep `publicReads` limited to intentional anonymous GETs such as sign-in status. Use `requiredQuery` to constrain service parameters. Platform rules scope these named operations. They do not change direct service routes, snapshot fields, record permissions or where code runs. Factory steps use `placement` to specify client or server execution.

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

Review the preview before adding `--apply`. The commands edit project JSON only. Commit reviewed changes before Plan pins the inputs.

- `harness plan configure SettingsPage --json` shows the entry, current permissions and available operations. A page operation is a name for a server request. The registry fixes the route, method and accepted arguments. Use `--bind` with an existing service and grant it in the same update.
- `harness plan database tasks.status --read owner --write role.editor --on added,changed,deleted --factory HomeServerFactory` plans a scalar field and events. First use requires both permissions. Adding a value, changing it and removing it are distinct. JSON null counts as a value. A missing key counts as absent. Resolve the editor role on the server.
- `harness plan configure TasksPage --records read.tasks.status,write.tasks.status` limits which fields the page can use. `--role viewer --records read.tasks.status` grants that role read access to the field on Tasks. The Hub currently confines records to the signed-in account. Only the host can pass a different owner and verified roles to the engine.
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

## Page and component visibility

In `designs/page-views.json`, generated pages default to `"signedIn"`. A component inherits its parent's visibility. Set `permission` to `"public"`, `"signedIn"` or a list of accepted roles. A child can only narrow its parent's audience. Role names must exist in `designs/page-access.json`. The host resolves roles on the server. Here is a page entry for an app with the named components and roles.

```json
{
  "welcome": {
    "name": "WelcomePage",
    "permission": "public",
    "actions": {},
    "layout": [
      { "component": "WelcomeHeading" },
      { "component": "AccountMenu", "permission": "signedIn" },
      { "component": "EditButton", "permission": ["owner", "editor"] }
    ]
  }
}
```

Preview changes with `harness plan configure WelcomePage --permission public` or `--permission owner,editor`. Use `--apply` to save. Each generated page still needs its own page access entry. An empty `read`, `queries` and `write` list is sufficient for static public content.

Public pages render outside the private workspace. Every query must also appear under the page ID in `execution.publicReads` and must be a GET. Guest views skip private snapshots, account records and remote actions. Keep sensitive data out of static copy and public responses. Hiding a component only controls rendering. The server must separately enforce access to its data and operations.

### Share a private page with one account

Enable view-only sharing on a role-restricted standalone page. Keep the recipient out of the design. The component supplies a stable account ID when the owner selects someone. This example assumes the project registers the named components and the owner role.

```json
{
  "report": {
    "name": "ReportPage",
    "permission": ["owner"],
    "sharing": "view",
    "actions": {
      "invite": { "share": "grant", "recipient": "event.accountId" },
      "remove": { "share": "revoke", "recipient": "event.accountId" }
    },
    "layout": [
      { "component": "ReportSummary" },
      {
        "component": "SharingControls",
        "permission": ["owner"],
        "props": { "onGrant": "actions.invite", "onRevoke": "actions.remove" }
      }
    ]
  }
}
```

Both actions POST to the page endpoint with `page=report&operation=sharePage`. Only the verified workspace owner with page access can grant or revoke. If the platform has an explicit operation list, include `sharePage`. Use a server-selected workspace and owner when binding `pageShares(driver, workspace, owner)`. Apply the reviewed engine migration that creates `harness_page_shares` before enabling sharing. No share rows are needed for ordinary pages.

A recipient signs in and opens the normal page URL. Both SSR and subsequent reads check the grant. Recipients retain their own roles. Only the fixed queries used in the layout and permitted to that recipient can run. Sharing never delegates a workspace snapshot, account records, writes or permission to reshare. A revoked recipient loses the grant on the next load or request. Content already displayed can remain visible until refresh. Revocation leaves independent role access intact. Sharing does not send a notification.

## Pages assembled from JSON

QuietHoursPage at `/?page=quiethours` declares `"use":["settings"]` and includes
`QuietHoursToggle` in its layout. The toggle reuses the shared SettingRow switch.
The page has no save action. The component reads the server-rendered snapshot and
updates one field through the engine.

```ts
import { useEngine } from '@harness/engine/components';

const engine = useEngine();
const settings = engine.use('settings', 'me');

async function toggle() {
  await engine.update('settings', 'me', { quietHours: !settings.quietHours });
}
```

Call `useEngine()` during component initialization. The host calls `provideEngine` once
per page instance. Read properties directly from the returned object so changes remain
reactive. The host disables writes on the server, during a pending request, and for
anonymous, offline and shared sessions. The server checks the session independently.

- `designs/database.json` maps the existing settings service to named fields and owner
  access. The page also needs grants for the read and write in `designs/page-access.json`.
  `writeFields` limits this page to a single `quiet.enabled` value. The separate Settings
  form can still save the entire schedule. Both use the same D1 row.
- `me` refers to the authenticated session. The request carries no account identity.
  Ordinary account records use the declared source name and record ID. Their updates
  include the revision, and the database enforces field permissions and triggers.
- The engine reloads the saved data after an update. Visible standalone resource pages
  also reload on focus, on return to the tab and every 30 seconds.
- `engine.run(name, inputs)` sends scalar inputs to a registered POST operation through
  the same page endpoint. A component cannot provide an arbitrary URL or server function.
- For simple controls, `"bind":"local.expanded"` connects `value` and `changed` locally.
  A named callback uses `"bind":{"checked":{"field":"data.task.done","event":"onCheck"}}`.

1. Add a unique page key and name under `pages` in that file. Bind an existing component's
   props and slots to `copy`, `local`, `data` and `actions`. The layout is a tree of existing
   components. The planner resolves the component inventory, including renames and merges.
2. Grant the page explicit `read`, `queries` and `write` lists in `designs/page-access.json`.
   User overrides can narrow them. A query names a registered GET operation and maps
   local output names to response paths. For a form, list the event fields to send, for example
   `"actions":{"changeNotifications":["quiet.enabled","quiet.start","quiet.end"]}`.
   An empty list sends no fields. Explicit mappings remain available for differently named fields. Local state cannot be named as an outbound source.
3. For account records declare permissions and triggers in `designs/database.json` and
   grant `read.collection.field` and `write.collection.field` on the page. A source such as
   `"records":{"task":{"collection":"tasks","id":"one","fields":{"done":"done"}}}`
   supports `"bind":{"value":"data.task.done"}` on a component with a `changed` callback.
   The engine reads the revision, rejects stale writes, runs registered database triggers
   and reloads the permitted fields. Apply the generated schema before using new fields.
4. Declare browser expectations in `designs/hub-checks.json`. Commit the inputs, then run
   `harness plan page HubPages --target engine --no-publish`,
   `harness build page HubPages --target engine --no-publish` and `harness test`.

Other hosts can import `@harness/engine/page-views` to parse the catalog, check bindings,
load data and run actions with their own transport. Keep role policy and identity on the
server. Only issued queries and explicitly selected fields belong in a rendered view.
Existing custom pages can adopt individual actions under `bindings`. Host-specific
components, custom services and new factory modules still require implementations.
