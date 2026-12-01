# Experimental contract tester

Run the pilot from the repository root with Bun and the pinned dependencies. The browser cases also require the Playwright Chromium headless shell on the test host.

```sh
bun scripts/contract-tester.ts --experimental --workers 4 specification/loops/generic-contract-tester/pilot.json
bun scripts/contract-tester.ts --experimental --workers 4 --repeat 5 specification/loops/generic-contract-tester/pilot.json
bun scripts/contract-tester.ts --experimental --coverage /path/to/frozen-616.tsv
```

The middle command runs 100 jobs using 20 distinct modules. Each command starts a new process. The suite shares one component build and one Chromium process across its cases. Each browser case gets a new context and each Node module job gets a new worker. The report includes suite wall time, per-case time and the controller's RSS at completion. Case failures or invalid cases exit 1. Input or setup errors exit 2. `--node-only` records browser cases as skipped, which leaves those cases unverified.

## Authoring cases

[The pilot](../../specification/loops/generic-contract-tester/pilot.json) contains examples of each shape. Supply `schemaVersion: 1` and a list of active registry units, each with a unique list of case IDs. The target must belong to its unit. Record inputs and expected results from the reviewed contract before running the implementation. Preserve a mismatch until the contract owner determines whether the contract or implementation needs a correction.

| Kind      | Inputs                                                                                                                                        | Exact expectation                                                                                  |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `call`    | Source and export, argument list or named fixture, and explicit constructor args for an instance method or getter                             | JSON `value`, `{ "undefined": true }`, or a `throws` object containing the error class and message |
| `cli`     | The owned Commander registration target and `argv`, with optional injected constructor dependencies for instance registrations                | Exit code, stdout and stderr                                                                       |
| `browser` | The owned Svelte default export, mount props or named fixture, optional plain-text snippets, and ordered click/type steps using role or label | Exact text or role visibility, form value, or checked state                                        |

Callable cases can inject providers by ID. The runner resolves each transcript entry against the unit's declared dependencies and the provider's registered operations. A fake accepts the next expected member and arguments, then returns or throws its scripted outcome. Extra, missing and out-of-order interactions fail the case. The named `empty-git` workspace fixture creates an empty repository in a temporary directory for cases that need local Git state.

This prototype supports trusted source and runs with synthetic external boundaries. Browser requests are restricted to the fixture server. For generated source, retain the parent pipeline's isolated workspace, network restrictions and credential controls. Injected fakes cover dependencies that the callable accepts. Direct imports that perform I/O need an approved fixture or a declared injection boundary.

## Coverage estimates

The scanner reads frozen unit IDs and the current registry. It counts declared operation outcomes, explicit setup/storage/error rows and scoped required component scenario states. A compatible row has a structural match in version 1 and still needs exact operands. It does not pair independent input and output examples, execute unseen cases, or treat scenario titles as test assertions. The report lists each excluded row and the first reason it cannot fit.

## Type rows

In `--shadow` mode, the type lane decides a row only from its `typeCheck` field. It never reads `arrange`, `call` or `assert`. A row in a type-only unit that has no `typeCheck` is reported `not-expressible` with the reason `type row has no typeCheck data`. The lane also decides any row that carries `typeCheck`, whatever kind of unit owns it. `evidence.throws` must be absent, `null` or `false`.

`typeCheck` is a JSON object in exactly one of the two forms below. The tester rejects unknown keys.

| Field          | Form   | Meaning                                                                                                                                                                                                                                          |
| -------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `file`         | both   | Repository-relative path, exactly as listed in the unit's `owns.source`. The path must be a file the unit owns, or the row is a `contract-defect`.                                                                                               |
| `type`         | value  | Name of a type that `file` exports (a plain identifier, no generics). If `file` does not export it, the row is `refused`.                                                                                                                        |
| `value`        | value  | JSON value assigned as a literal to a constant of `type`.                                                                                                                                                                                        |
| `compiles`     | value  | `true`: the type must accept `value`. `false`: the type must reject `value`.                                                                                                                                                                     |
| `read`         | value  | Optional, `compiles: true` only. A non-empty list of `{ "path": "a.b.0", "equals": <JSON> }`. `path` is a dot path into `value`; numeric segments index arrays. `equals` must deep-equal the value at `path`, or the row is a `contract-defect`. |
| `valueExports` | export | Exact list of runtime (value) export names of `file`, in any order. Use `[]` for a module that only exports types.                                                                                                                               |

How the value form is decided:

- Any TypeScript error in any source file the unit owns makes the row `refused`.
- The named type must not be `any` or `unknown`. A row is `refused` if the type accepts an unrelated object, or if a `read` path accepts any value.
- For `compiles: true`, each `read` path must be readable from a constant of `type` that holds `value`.
- Locked values must agree. With `read`, `evidence.values` must equal the list of `read[].equals` values. Without `read`, `evidence.values` must equal `[compiles]`. A row that breaks either rule is a `contract-defect`. An absent or empty `evidence.values` skips this check.
- The export form proves `Object.keys(namespace)` exactly. The tester does not compare it with `evidence.values`.

A type that accepts a value:

```json
{
	"caseId": "finished-verified-false",
	"kind": "state",
	"evidence": { "lane": "node", "values": [false], "throws": null },
	"typeCheck": {
		"file": "packages/desktop/src/models/development-tooling/RunContext.types.ts",
		"type": "RunEvent",
		"value": { "runId": "r1", "kind": "finished", "summary": "done", "verified": false },
		"compiles": true,
		"read": [{ "path": "verified", "equals": false }]
	}
}
```

A type that rejects a value (`verified` is the literal type `false`):

```json
{
	"caseId": "finished-verified-true-rejected",
	"kind": "state",
	"evidence": { "lane": "node", "values": [false], "throws": null },
	"typeCheck": {
		"file": "packages/desktop/src/models/development-tooling/RunContext.types.ts",
		"type": "RunEvent",
		"value": { "runId": "r1", "kind": "finished", "summary": "done", "verified": true },
		"compiles": false
	}
}
```

A module that has no runtime exports:

```json
{
	"caseId": "relay-host-types-no-keys",
	"kind": "state",
	"evidence": { "lane": "node", "values": [0], "throws": null },
	"typeCheck": {
		"file": "packages/relay/src/models/networking-security/RelayHost.types.ts",
		"valueExports": []
	}
}
```

## Node render rows

In `--shadow` mode, a row with `evidence.lane: "node"` and an `ssr` field is decided by rendering the component to HTML in a child process (no browser, no clicks) and reading the HTML by selector. Use it for a check that only reads what the component renders from its props.

```json
{
	"caseId": "title-rendered",
	"evidence": { "lane": "node", "values": ["Sort items", false], "throws": null },
	"ssr": {
		"pkgDir": "packages/reports",
		"componentFile": "packages/reports/src/components/shared-primitives/Select.svelte",
		"props": { "label": "Sort", "title": "Sort items" },
		"snippets": { "children": "<option value=\"\">None</option>" },
		"checks": [
			{ "kind": "attr", "selector": "select", "name": "title", "equals": "Sort items" },
			{ "kind": "hasClass", "selector": "span.report-select", "name": "compact", "equals": false }
		]
	}
}
```

- `pkgDir` is the package folder of the component; `componentFile` is a source file the unit owns, repo-relative. `props` is plain JSON. `snippets` maps a snippet prop name to HTML text; leave it out when the component takes none.
- What JSON cannot hold is given by three optional fields, described below: `functions` (a member the component calls), `builds` (a prop made by real code) and `modules` (a replacement for a module the component imports).
- Check kinds: `count` (number of elements matching the selector), `text`, `textStartsWith` and `textContains` (the text of the first matching element; see "Text checks"), `attr` (`name`, `equals` a string, or `null` for an absent attribute), `hasAttr` (`name`, `equals` true or false), `hasClass` (`name`, `equals` true or false).
- Selectors: tag, `.class`, `#id`, `[attr]`, `[attr="value"]` and the other attribute operators, compounds, descendant and child combinators, and comma lists. Anything else is `not-expressible`. In every selector, here and in browser rows, use native tag names: an `hx-*` tag in component source is compiled to the native tag (`hx-span` is a `span`, `hx-li` an `li`), so a selector that names `hx-span` matches nothing.
- Every check yields one observed value, in order. `evidence.values` must be exactly that list: here `["Sort items", false]`.
- A component that throws while rendering is decided against `evidence.throws` (`{ "className", "message" }`, real class and exact message).
- A row that needs a click, typing, a recorded callback, a two-way prop, an effect or a settled promise is a browser row, not a node render row. The server render never runs `onMount` or `$effect`, and it shows only the first, pending state of `{#await}`.

### Text checks

The three text kinds are the same in a node render row (`kind`, with `equals`) and in a browser fixture (`read`, with `expect`):

```json
{ "kind": "textStartsWith", "selector": "li.chat-message", "equals": "You: " }
```

| Kind             | Passes when                                    | Whitespace dropped from the text and from the expected value alike |
| ---------------- | ---------------------------------------------- | ------------------------------------------------------------------ |
| `text`           | the whole text is the expected value           | at the start and at the end                                        |
| `textStartsWith` | the text begins with the expected value        | at the start only                                                  |
| `textContains`   | the expected value occurs anywhere in the text | none                                                               |

- The text read from the page and the expected value always go through the same rule, so a locked value such as `"You: "` is matched by `text` against an element whose text is `You: `. Whitespace inside the compared text is never changed: `textStartsWith` `"You: "` is refused for the text `You:hi`.
- Use `textStartsWith` or `textContains` when the contract locks only a part of a longer text (`"You: "` of `You: hi`). Their expected value must hold a character that is not whitespace, or the row is `not-expressible`.
- A check that passes yields its expected value exactly as written, so `evidence.values` must hold that very string (`"You: "`, not `"You:"`).

### Which to use

| The component...                                                              | Give it                                                                                  |
| ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| only reads data from its props                                                | plain `props`                                                                            |
| calls a member of a prop (`evidence.url(...)`, `workspace.path()`)            | `functions`                                                                              |
| takes a store with many members (`workspace`)                                 | `builds`: build the real store, set fields with `assign`, then override with `functions` |
| creates its own store or service from an import (`createProjectAgentStore()`) | `modules`                                                                                |
| must run an effect, be clicked, or show what a promise settles to             | a browser `fixture` (see "Browser rows"), not `ssr`                                      |

The tester never guesses. Stand-in data that cannot be applied exactly makes the row `not-expressible`, and a row that names a wrong file or export is a `contract-defect`. The reason starts with `Cannot use` and names the field, for example `Cannot use ssr.functions[0].path: workspace.path already holds a value.`

### `functions`: a member the component calls

`ssr.functions` is a list of:

```json
{ "path": "workspace.path", "how": "returns", "value": "/p/1", "functions": [] }
```

| Field       | Meaning                                                                                                                                                                                                                          |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `path`      | Dotted path into `props`. The last name becomes a function. A path of one name (`"format"`) defines the prop itself.                                                                                                             |
| `how`       | `returns`: returns `value`. `resolves`: returns a promise resolved with `value`. `rejects`: returns a promise rejected with `new Error(value)`. `pending`: returns a promise that never settles.                                 |
| `value`     | JSON. Every call gets its own deep copy. Leave it out to return or resolve `undefined`. With `rejects` it must be a string (the error message). With `pending` it must be absent or `null`.                                      |
| `functions` | Optional, only with `returns` or `resolves` and an object `value`: the same shape again, with paths relative to the returned or resolved value. Use it when the component calls a member of what a function returns (`a().b()`). |

Path rules (a row that breaks one is `not-expressible`, and the reason names the path):

- Every parent name must already be an object in `props`. A missing parent (`parent workspace.bridge is missing`) and a parent that is a string, number, array or `null` are refused. Write the parent as `{}` in `props`.
- The last name must be free: a path that already holds a value in `props`, even `null`, is refused.
- A path may be given only once.
- Arguments are ignored and calls are not recorded. A check on the arguments or the number of calls is a browser row.

RuntimeAudio calls `evidence.url(side, file)` inside `{#await}`. A promise that never settles keeps the loading text:

```json
{
	"caseId": "loading-text",
	"evidence": { "lane": "node", "values": ["Reading the clip…"], "throws": null },
	"ssr": {
		"pkgDir": "packages/desktop",
		"componentFile": "packages/desktop/src/components/reports-media/RuntimeAudio.svelte",
		"props": {
			"result": {
				"scope": { "commit": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", "parent": null },
				"evidence": {
					"mode": "current",
					"before": null,
					"after": {
						"commit": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
						"record": null,
						"captures": [
							{
								"scenario": "greeting",
								"state": "default",
								"usable": true,
								"current": true,
								"capture": {
									"kind": "audio",
									"evidence": "clip",
									"status": "passed",
									"media": "media/greeting.wav",
									"path": "media/greeting.wav",
									"mediaType": "audio/wav"
								}
							}
						]
					},
					"scenarios": []
				}
			},
			"evidence": {}
		},
		"functions": [{ "path": "evidence.url", "how": "pending" }],
		"checks": [{ "kind": "text", "selector": "p.muted", "equals": "Reading the clip…" }]
	}
}
```

`evidence` is written as `{}` in `props` so that `evidence.url` has a parent. A function whose result has members of its own:

```json
{
	"path": "workspace.bridge.snapshot",
	"how": "returns",
	"value": { "title": "Alpha" },
	"functions": [{ "path": "refresh", "how": "resolves", "value": null }]
}
```

### `builds`: a prop made by real code

`ssr.builds` is a list of:

```json
{
	"path": "workspace",
	"file": "packages/desktop/src/lib/stores/projects-sessions/workspace.svelte.ts",
	"export": "createWorkspaceStore",
	"args": [],
	"assign": { "pinned": false }
}
```

- The value at `path` is `export(...args)`, called once for the render, with every key of `assign` then set on the result (`result[key] = value`). `args` and `assign` are JSON; both are optional. The call is synchronous: a promise it returns is not awaited.
- `path` follows the path rules above: its parents are objects in `props` and it holds no value in `props`. Do not also put the prop in `props`.
- `file` is repo-relative with its real extension (`workspace.svelte.ts`, not `workspace.svelte`). It is loaded through the same Vite server as the component, so runes and package aliases work.
- `functions` are applied after `builds`. A `functions` path below a built path (`workspace.path`) may replace a member the built value already has. Its parents only need to be objects on the built value.
- `contract-defect`: `file` does not exist or leaves the repository; `file` is owned by the unit under test; `export` is missing or is not a function; the call throws (the reason carries the message); `assign` cannot be set.

NavBar reads many members of `workspace`, so the real store is built and given a snapshot:

```json
{
	"caseId": "account-default-absent",
	"evidence": { "lane": "node", "values": [0, false], "throws": null },
	"ssr": {
		"pkgDir": "packages/desktop",
		"componentFile": "packages/desktop/src/components/projects-sessions/nav-bar/NavBar.svelte",
		"props": {},
		"builds": [
			{
				"path": "workspace",
				"file": "packages/desktop/src/lib/stores/projects-sessions/workspace.svelte.ts",
				"export": "createWorkspaceStore",
				"args": [],
				"assign": {
					"snapshot": {
						"project": { "name": "Alpha", "root": "/alpha", "id": "local-alpha" },
						"revision": {
							"branch": "main",
							"commit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
							"tip": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
							"atTip": true
						},
						"branches": [],
						"commits": [],
						"entities": [],
						"writable": true
					},
					"pinned": false
				}
			}
		],
		"checks": [
			{ "kind": "count", "selector": "div.account", "equals": 0 },
			{ "kind": "hasClass", "selector": "header", "name": "with-account", "equals": false }
		]
	}
}
```

To change one member of the built store, add for example `"functions": [{ "path": "workspace.path", "how": "returns", "value": "/p/1" }]`.

### `modules`: a replacement for an imported module

`ssr.modules` is a list of:

```json
{
	"file": "packages/desktop/src/lib/stores/agents-providers/projectAgent.svelte.ts",
	"exports": { "LIMIT": 3 },
	"functions": [{ "path": "createProjectAgentStore", "how": "returns", "value": {} }]
}
```

- For this one render, every import that resolves to `file`, from the component or from anything it imports, gets only the listed exports. `exports` maps an export name to a JSON constant. `functions` has the shape described above, with `path` the export name. `default` is allowed as a name. A dotted `functions` path places a function inside an object listed in `exports`.
- `file` is repo-relative with its real extension, whatever the import statement says (`'../../lib/stores/agents-providers/projectAgent.svelte'` is the file `projectAgent.svelte.ts`). A module SvelteKit provides is no file of the repository: name it as the code imports it, `$app/state`, `$app/navigation` or `$env/dynamic/private` (only `$app/...` and `$env/...` names are taken this way).
- The row is rendered on a server of its own, so the stand-in never reaches another row, and the next row sees the real module again.
- `not-expressible`: the same `file` twice; an export named twice (in `exports` and `functions`, or twice in `functions`); an entry with no exports; an unknown key.
- `contract-defect`: `file` does not exist or leaves the repository; `file` is the rendered component or any file owned by the unit under test (a row may not replace the code it checks); the rendered code imports a name the stand-in does not list (the reason names the importing file and the name). List every name that is imported, not only the ones the check reads.

ProjectAgent creates its store itself with `createProjectAgentStore(workspace)`. The stand-in returns the store state the check is about; `workspace` is still the real store:

```json
{
	"caseId": "error-alert",
	"evidence": { "lane": "node", "values": ["Failed"], "throws": null },
	"ssr": {
		"pkgDir": "packages/desktop",
		"componentFile": "packages/desktop/src/components/agents-providers/ProjectAgent.svelte",
		"props": { "open": true },
		"builds": [
			{
				"path": "workspace",
				"file": "packages/desktop/src/lib/stores/projects-sessions/workspace.svelte.ts",
				"export": "createWorkspaceStore"
			}
		],
		"modules": [
			{
				"file": "packages/desktop/src/lib/stores/agents-providers/projectAgent.svelte.ts",
				"functions": [
					{
						"path": "createProjectAgentStore",
						"how": "returns",
						"value": {
							"allowed": true,
							"messages": [],
							"asked": "",
							"said": "",
							"status": "",
							"error": "Failed",
							"notice": "",
							"saved": null,
							"active": false,
							"runId": null,
							"modes": [],
							"providers": [],
							"approved": []
						},
						"functions": [
							{ "path": "listen", "how": "returns" },
							{ "path": "loadProviders", "how": "resolves" },
							{ "path": "comment", "how": "resolves" },
							{ "path": "send", "how": "resolves" },
							{ "path": "cancel", "how": "resolves" }
						]
					}
				],
				"exports": {}
			}
		],
		"checks": [{ "kind": "text", "selector": "p[role=alert]", "equals": "Failed" }]
	}
}
```

## Browser rows

A browser row written by the contract pipeline carries a `fixture`:

```json
{
	"file": "packages/reports/src/components/Select.svelte",
	"props": "{\"label\":\"Pick\",\"value\":\"a\"}",
	"answers": [{ "prop": "onchange", "how": "records", "value": null }],
	"bindings": ["value"],
	"children": "<option value=\"a\">a</option><option value=\"b\">b</option>",
	"path": null,
	"actions": [
		{ "do": "select", "role": "combobox", "name": "Pick", "selector": null, "value": "b" }
	],
	"checks": [
		{ "read": "bound", "role": null, "name": null, "selector": null, "of": "value", "expect": "b" }
	]
}
```

- `props` is the JSON text of the props object. A two-way prop named in `bindings` needs an initial value in `props` when the component gives it a default.
- `answers`: a function prop and what it does: `records` (only counts calls), `returns`, `resolves` (`value` is JSON text), `rejects` (`value` is the error message), `pending` (a promise that never settles; `value` is `null`). Every answered function also records its calls.
- `answers[].prop` may be a dotted path such as `evidence.url`, for a function inside a prop object. The path rules of a node render row apply: every parent must be an object in `props` (write `"evidence": {}`), the last name must hold no value in `props`, and a path is answered once. A `calls` or `lastCallFirstArgument` check names the same dotted path in `of`.
- `modules` (optional) replaces imported modules for this one mount. It has the shape and the refusal rules of `ssr.modules` in "Node render rows"; the reason names `modules[...]`.
- `actions`: `click`, `fill`, `press`, `select`, each on a target given by `role` + `name`, or by `selector`.
- `checks` `read`: `count`, `text`, `textStartsWith`, `textContains`, `attribute` (`of` names it; `expect: null` means absent), `value`, `visible`, `calls` (`of` names the recorded prop), `lastCallFirstArgument`, `bound` (`of` names the two-way prop), `path`, `historyAdded`. `expect` is a string, number, boolean or null and is compared exactly, except for the edge whitespace rule of the three text reads ("Text checks" in "Node render rows").

In `--shadow` mode, a row with `evidence.lane: "browser"` is decided from its structured `browser` spec, or else from the contract pipeline's `fixture` (mapped by `pipelineFixture.ts`). A fixture field that cannot be mapped exactly makes the row `not-expressible`, and the reason names the field. A row whose fixture is `null` is `not-expressible`.

A row with `evidence.lane: "node"` that has no `ssr` field but carries a non-null `fixture` (or a `browser` spec) is also decided by the browser lane, by the same rules. Its result keeps `"lane": "node"` and adds `"decidedBy": "browser"`. Use this for a check whose locked lane is `node` but which needs an effect, a click or a settled promise. A node row that has `ssr` is decided by the server render and its `fixture` is ignored, so leave `ssr` out of such a row. A node row with `ssr` and a `browser` spec that clicks, types or selects is a `contract-defect`. A node row with neither `ssr` nor browser data is `not-expressible`.

RuntimeAudio shows the error text only after `evidence.url(...)` has rejected, which the server render never shows. The row keeps its locked lane and is given a `fixture`:

```json
{
	"caseId": "clip-error",
	"evidence": { "lane": "node", "values": ["boom"], "throws": null },
	"fixture": {
		"file": "packages/desktop/src/components/reports-media/RuntimeAudio.svelte",
		"props": "{\"result\":{\"scope\":{\"commit\":\"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb\",\"parent\":null},\"evidence\":{\"mode\":\"current\",\"before\":null,\"after\":{\"commit\":\"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb\",\"record\":null,\"captures\":[{\"scenario\":\"greeting\",\"state\":\"default\",\"usable\":true,\"current\":true,\"capture\":{\"kind\":\"audio\",\"evidence\":\"clip\",\"status\":\"passed\",\"media\":\"media/greeting.wav\",\"path\":\"media/greeting.wav\",\"mediaType\":\"audio/wav\"}}]},\"scenarios\":[]}},\"evidence\":{}}",
		"answers": [{ "prop": "evidence.url", "how": "rejects", "value": "boom" }],
		"bindings": [],
		"children": null,
		"path": null,
		"actions": [],
		"checks": [
			{
				"read": "text",
				"role": null,
				"name": null,
				"selector": "p.runtime-audio-runtime-gap > span:last-child",
				"of": null,
				"expect": "boom"
			}
		]
	}
}
```

`props` is the JSON text of the same props as the `loading-text` example in "Node render rows".

- The row may mount only a source file its unit owns (`owns.source` in `specification/units/<id>.json`). Any other file is a `contract-defect`.
- Role names and text match exactly. A text, value or attribute read must match exactly one element.
- Each check is polled until it matches, up to the step deadline. All checks must then keep matching for a settle window (500 ms by default). A state that changes a moment later is therefore refused.
- Page errors are read after the checks and the settle window.
- Mount, each action and each check have a real deadline. `timeout` comes only from a typed deadline or a Playwright `TimeoutError`, never from error text. An action target that never renders is refused.
- A check on a callback or binding that the row never registered is a `contract-defect`.
- Components under `packages/desktop` are mounted by that package's Vite config. That config provides the `$desktop`, `$shared` and `$reports` aliases and SvelteKit's `$app/*` modules.

## Call rows

In `--shadow` mode, the call lane decides a node row only from its `invoke` field. It never reads `arrange`, `call` or `assert`. `invoke` describes one judged call (a function, a constructor or a method) as plain JSON. The call runs in a fresh child process per row, so rows share no module state. The tester rejects unknown keys (`not-expressible`). A store (`*.svelte.ts`), an endpoint (`+server.ts`), a command module and a `load` function are call rows too: see "Stores", "Endpoints", "Command lines" and "Pages and layouts" below.

| Field       | Meaning                                                                                                                                                                                                                                                                                                                                                 |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `file`      | Repository-relative path of the module, exactly as listed in the unit's `owns.source`. Any other file is a `contract-defect`. A `*.svelte.ts` module needs `pkgDir`; a `.svelte` component cannot be loaded (`not-expressible`).                                                                                                                        |
| `export`    | Name of an export of `file` (`default` for the default export). A missing export is `refused`.                                                                                                                                                                                                                                                          |
| `construct` | Optional list of constructor arguments. When present, `export` is a class and is built with `new Export(...construct)`.                                                                                                                                                                                                                                 |
| `method`    | Optional method name. With `construct` it is called on the new instance. Without `construct` it is called on the export itself (a static method or a member of an exported object). With `construct` and no `method`, the construction is the judged call: give no `args` and expect only a `throws`.                                                   |
| `args`      | List of arguments of the judged call. Default `[]`.                                                                                                                                                                                                                                                                                                     |
| `await`     | `true` when the call returns a promise; the settled value or the rejection is judged. Default `false`: a call that returns a promise is `refused`.                                                                                                                                                                                                      |
| `pkgDir`    | Optional package folder (`packages/desktop`). When given, every module of the row is loaded through that package's Vite server, as the server render lane loads components: Svelte runes are compiled, and package aliases and SvelteKit's `$app/*` modules resolve. Starting the server has its own 60 second limit, which is not part of `timeoutMs`. |
| `modules`   | Optional, needs `pkgDir`: replaces imported modules for this one row. It has the shape and the refusal rules of `ssr.modules` in "Node render rows"; the reason names `invoke.modules[...]`.                                                                                                                                                            |
| `asValue`   | Optional `true`: the export is not called, it is the result itself (a store object the module exports). Give no `construct`, `method`, `args` or `await` with it.                                                                                                                                                                                       |
| `then`      | Optional ordered list of steps made on the result after the judged call (see "Stores").                                                                                                                                                                                                                                                                 |
| `request`   | Optional: the judged call is an endpoint handler answering this request (see "Endpoints"). Give no `args`, `await`, `asValue` or `then` with it.                                                                                                                                                                                                        |
| `argv`      | Optional list of strings: the judged call registers a Commander command and parses these arguments (see "Command lines"). Give no `args`, `await`, `asValue`, `then` or `request` with it.                                                                                                                                                              |
| `fakes`     | Optional map from a name to a scripted fake function (see below).                                                                                                                                                                                                                                                                                       |
| `prepare`   | Optional ordered list of calls made before the judged call. Each step has a `name` and its own `file`, `export`, `construct`, `method`, `args` and `await`. Its result is kept under `name`. `file` must belong to the unit or to a unit listed in its `dependencies`.                                                                                  |
| `expect`    | What must happen: at least one of `returns`, `throws` and `observe` (see below).                                                                                                                                                                                                                                                                        |
| `timeoutMs` | Optional deadline from 100 to 60000, default 10000. A call still running at the deadline (an endless loop or a promise that never settles) is stopped and the row is `timeout`.                                                                                                                                                                         |

Values (`construct`, `args`, replies and expectations) are plain JSON. An object with exactly one of these keys stands for a value JSON cannot hold:

- `{ "$fake": "name" }`: the fake function `name`. It can be an argument or a field of an object, for example a constructor option.
- `{ "$ref": "name" }` or `{ "$ref": "name.path.0" }`: the result of the prepare step `name`, or a property path into it.
- `{ "$undefined": true }`: `undefined`.
- `{ "$bytes": [1, 2, 255] }`: a `Uint8Array`.
- `{ "$date": "2026-01-01T00:00:00.000Z" }`: a `Date`.
- `{ "$url": "https://example.test/items/7?tab=open" }`: a `URL`.
- `{ "$response": { "status": 404, "headers": {}, "json": { "name": "Seven" } } }`: a `Response`, for a stand-in of `fetch`. Every key is optional; `status` defaults to 200; give `json` or `text`, not both. A new response is made for every use. An expectation cannot hold one (`contract-defect`): read what the code made of it instead.

Each fake has exactly one of `replies` and `always`, and optionally `expectCalls`:

- `replies`: a list; the first entry answers the first call, and so on. A call after the last entry makes the row `refused`.
- `always`: one reply that answers every call.
- A reply is one of `{ "returns": value }`, `{ "resolves": value }` (a resolved promise), `{ "returnsArg": 0 }` (returns its own argument at that index), `{ "throws": error }` and `{ "rejects": error }` (a rejected promise). `error` is `{ "class", "message" }` for `new Class(message)` or `{ "class", "construct": [...] }` for `new Class(...construct)`, with an optional `file` as in `expect.throws`.
- `expectCalls`: the exact list of argument lists the fake must receive, one per call, in order. A different number of calls or a different argument makes the row `refused`. `[]` means the fake must not be called. Without `expectCalls` the calls are not checked. Calls made during `prepare` count.

`expect` fields:

- `returns`: the exact result, by deep strict equality. An extra key, a missing key or a key whose value is `undefined` makes the row `refused`.
- `throws`: `{ "class", "message" }` with an optional `file`. The thrown value must be an instance of exactly that class (not a subclass, and not another error that only carries its name) and have exactly that message. The class is the export named `class` of `file` when given (a file of the unit or of a unit in its `dependencies`), otherwise of one of the unit's own source files, otherwise a built-in such as `Error` or `TypeError`.
- `observe`: a list of `{ "value": path, "equals": value }`. A path is `result`, `result.user.0.id`, `error.message`, `fakes.<name>.callCount`, `fakes.<name>.calls.<call>.<argument>.<path>` or `steps.<step>.<path>`, what a `then` step returned (indexes start at 0). An optional `test` turns the value into `true` or `false` first: `"defined"`, `"nonEmptyString"` or `{ "equalTo": value }`.

`returns` cannot be combined with `throws` or with an `error` path (`contract-defect`). A call that throws is accepted only when `throws` or an `error` path says so. When the result cannot be stated in row data (a function, a class instance, `NaN`) and differs from the expectation, the row is `not-expressible`.

The row's `evidence` must agree with `invoke`, or the row is a `contract-defect`. A non-null `evidence.throws` (`{ "className", "message" }`) must name the class and message of `expect.throws`. A non-empty `evidence.values` must equal the list of `observe[].equals` values, or `[returns]` when there is no `observe`. `evidence.lane` must not be `browser`.

A function:

```json
{
	"caseId": "kebab-case",
	"kind": "state",
	"evidence": { "lane": "node", "values": ["hello-world"], "throws": null },
	"invoke": {
		"file": "src/helpers/strings/case.ts",
		"export": "toKebabCase",
		"args": ["Hello world"],
		"expect": { "returns": "hello-world" }
	}
}
```

A class method with a fake dependency passed as a constructor option:

```json
{
	"caseId": "greets-user",
	"kind": "state",
	"evidence": { "lane": "node", "values": ["Hello Ada", 1], "throws": null },
	"invoke": {
		"file": "src/services/users/UserService.ts",
		"export": "UserService",
		"construct": [{ "fetchUser": { "$fake": "fetchUser" }, "retries": 2 }],
		"method": "greet",
		"args": ["u1"],
		"await": true,
		"fakes": {
			"fetchUser": {
				"replies": [{ "resolves": { "name": "Ada" } }],
				"expectCalls": [["u1"]]
			}
		},
		"expect": {
			"observe": [
				{ "value": "result", "equals": "Hello Ada" },
				{ "value": "fakes.fetchUser.callCount", "equals": 1 }
			]
		}
	}
}
```

An expected error:

```json
{
	"caseId": "user-missing",
	"kind": "error",
	"evidence": {
		"lane": "node",
		"values": [],
		"throws": { "className": "NotFoundError", "message": "No user u1." }
	},
	"invoke": {
		"file": "src/services/users/UserService.ts",
		"export": "UserService",
		"construct": [{ "fetchUser": { "$fake": "fetchUser" } }],
		"method": "greet",
		"args": ["u1"],
		"await": true,
		"fakes": { "fetchUser": { "replies": [{ "resolves": null }] } },
		"expect": {
			"throws": { "class": "NotFoundError", "message": "No user u1." }
		}
	}
}
```

A value built by a dependency unit and passed with `$ref`:

```json
{
	"file": "src/services/keys/KeyService.ts",
	"export": "keyId",
	"prepare": [
		{
			"name": "pair",
			"file": "src/utils/keys/makeKeys.ts",
			"export": "makeKeys",
			"await": true
		}
	],
	"args": [{ "$ref": "pair.publicKey" }],
	"await": true,
	"expect": {
		"observe": [{ "value": "result", "test": "nonEmptyString", "equals": true }]
	}
}
```

### Stores

A store is a `*.svelte.ts` module that keeps rune state. Give `pkgDir`, so the module is compiled by Svelte, then say in `then` what is done to the store, and read its state with `observe`:

```json
{
	"caseId": "remember-newest-first",
	"kind": "state",
	"evidence": { "lane": "node", "values": ["d2", 1, ""], "throws": null },
	"invoke": {
		"pkgDir": "packages/desktop",
		"file": "packages/desktop/src/lib/development-tooling/stores/deploymentActivity.svelte.ts",
		"export": "createDeploymentActivityStore",
		"args": [{}],
		"then": [
			{ "method": "remember", "args": [{ "id": "d1", "finishedAt": "2026-01-01T00:00:00.000Z" }] },
			{ "method": "remember", "args": [{ "id": "d2" }] }
		],
		"expect": {
			"observe": [
				{ "value": "result.items.0.id", "equals": "d2" },
				{ "value": "result.activeCount", "equals": 1 },
				{ "value": "result.error", "equals": "" }
			]
		}
	}
}
```

- The judged call makes the store: here `createDeploymentActivityStore({})`. Its result is `result`. For a class, give `construct` and no `method`: the new instance is the result. For a store object the module exports, give `"asValue": true`.
- A `then` step is `{ "method", "args", "await" }` (a method called on the result; `await` as for the judged call) or `{ "set": "name", "value": <JSON> }` (`result.name = value`). Steps run in order. `args` and `value` take the markers above, so a step can be handed a `$fake`.
- `observe` paths are read after the last step. `result.count` reads a getter like any member. `steps.0` is what the first step returned; a `set` step returns `undefined`.
- A step that throws ends the row as a thrown error, judged by `expect.throws` or an `error` path. A method that does not exist, a member that cannot be set (a getter without a setter) and a promise without `"await": true` are `refused`, and the reason names `invoke.then[n]`.
- `contract-defect`: a `steps.<n>` path that names no step; a `pkgDir` that is not a folder of the repository. `not-expressible`: a `*.svelte.ts` file without `pkgDir`; `modules` without `pkgDir`; `asValue` next to `args`.
- The module is compiled as for a server render. State, getters and `$derived` values work; `$effect` never runs. A check that needs an effect, or the store inside a mounted component, is a browser row.

### Endpoints

An endpoint is a `+server.ts` module that exports `GET`, `POST` and so on. `request` describes the request; the handler named by `export` is called with it once, its promise is awaited, and what it answers is the result:

```json
{
	"caseId": "head-archive-metadata",
	"kind": "state",
	"evidence": { "lane": "node", "values": [200, "42", 1], "throws": null },
	"invoke": {
		"pkgDir": "packages/hub",
		"file": "packages/hub/src/routes/downloads/[asset]/+server.ts",
		"export": "HEAD",
		"request": {
			"method": "HEAD",
			"url": "https://hub.example/downloads/Harness-mac-arm64.zip",
			"params": { "asset": "Harness-mac-arm64.zip" },
			"platform": {
				"env": {
					"HARNESS_MAC_DOWNLOAD_KEY": "releases/mac-arm64/0123456789abcdef0123456789abcdef01234567/Harness.zip",
					"DOWNLOADS": { "head": { "$fake": "head" } }
				}
			}
		},
		"fakes": { "head": { "replies": [{ "resolves": { "size": 42 } }] } },
		"expect": {
			"observe": [
				{ "value": "result.status", "equals": 200 },
				{ "value": "result.headers.content-length", "equals": "42" },
				{ "value": "fakes.head.callCount", "equals": 1 }
			]
		}
	}
}
```

| `request` field | Meaning                                                                                                                                                                                         |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `method`        | The request method, in capitals. `export` names the handler and is usually the same word.                                                                                                       |
| `url`           | The absolute URL. The handler gets it as `event.url` and as `event.request.url`.                                                                                                                |
| `headers`       | Optional request headers, name to value.                                                                                                                                                        |
| `body`          | Optional `{ "json": <JSON> }` (sent as JSON text, with `content-type: application/json` unless `headers` names a type) or `{ "text": "..." }`. Not with `GET` or `HEAD`.                        |
| `params`        | Optional route parameters, name to string. Default `{}`.                                                                                                                                        |
| `locals`        | Optional `event.locals`, an object. Default `{}`. Takes the markers of a call row, so a member can be a `$fake`.                                                                                |
| `platform`      | Optional `event.platform`, with markers. Absent means `undefined`.                                                                                                                              |
| `event`         | Optional other members of the event (`cookies`, `fetch`, `getClientAddress`, `setHeaders`), an object with markers. A member the row does not give is `undefined`: the tester makes nothing up. |

- The result is `{ "status", "headers", "text", "json" }`. `headers` holds every response header by lower-case name. `text` is the whole body. `json` is the parsed body and is present only when the response's content type is JSON and the text parses.
- SvelteKit's `error(404, 'Gone')` thrown by the handler is the result `{ "status": 404, "headers": {}, "json": { "message": "Gone" }, "text": "{\"message\":\"Gone\"}" }`. A thrown `redirect(303, '/next')` is `{ "status": 303, "headers": { "location": "/next" }, "text": "" }`. Any other thrown value is a thrown error, judged by `expect.throws` or an `error` path.
- Imports are replaced with `modules`, and members of `locals`, `platform` and `event` are scripted with `fakes`, whose `expectCalls` checks what the handler passed.
- `refused`: the handler returns something that is not a `Response`; `export` is missing or is not a function. `not-expressible`: a relative `url`; a `body` with `GET` or `HEAD`; `event.locals` (give `request.locals`); `request` next to `args`. A body that never ends (an open event stream) is a `timeout`.

### Command lines

A command module registers commands on a Commander program. With `argv`, the target named by `file`, `export`, `construct` and `method` is called once with a fresh program named `harness`, and the program then parses `argv` (the words after the program name). The result is `{ "exit", "stdout", "stderr" }`:

```json
{
	"caseId": "prompt-prints-service-text",
	"kind": "state",
	"evidence": {
		"lane": "node",
		"values": [{ "exit": 0, "stdout": "Implement the module.\n", "stderr": "" }],
		"throws": null
	},
	"invoke": {
		"file": "src/commands/agents-providers/ModuleTaskCommand.ts",
		"export": "ModuleTaskCommand",
		"construct": [{ "prompt": { "$fake": "prompt" } }],
		"method": "register",
		"argv": ["prompt", "task-7"],
		"fakes": {
			"prompt": {
				"replies": [{ "resolves": "Implement the module." }],
				"expectCalls": [["task-7"]]
			}
		},
		"expect": { "returns": { "exit": 0, "stdout": "Implement the module.\n", "stderr": "" } }
	}
}
```

- The target is a registration function: an exported function (`"export": "registerGreet"`), or a method of a class built with `construct`, whose arguments carry the injected dependencies as `$fake`. Each fake's `expectCalls` checks what the command passed to it.
- `stdout` and `stderr` hold what Commander printed (help and its own errors, 80 columns wide), every `console.log` (stdout), `console.warn` and `console.error` (stderr) line, and what was written to `process.stdout` and `process.stderr`.
- `exit` is Commander's exit code for a parse error or `--help`; else the code given to `process.exit`, which stops the command without ending the tester; else the `process.exitCode` the command left; else `0`.
- State the whole result with `returns`, or single members with `observe` (`result.exit`, `result.stderr`). An action that throws anything else is a thrown error, judged by `expect.throws`.
- The Commander setup is the one `executeCliCase.ts` uses for `cli` cases of the pilot suite; this lane also reads `process.exit`, `process.exitCode` and the process streams.
- `not-expressible`: `argv` next to `args`, `await`, `asValue`, `then` or `request`; an `argv` entry that is not a string. `contract-defect`: a class given `construct` and no `method`. `refused`: the target is not exported or is not a function.

### Pages and layouts

A page (`+page.svelte`) or a layout (`+layout.svelte`) is rendered like any component, by a node render row (`ssr`, see "Node render rows"). Its `load` function (`+page.ts`, `+page.server.ts`, `+layout.ts`, `+layout.server.ts`) is a call row. Both rows belong to the unit that owns the files.

The page gets what SvelteKit would hand it as props: `data`, and `form` when it reads one. A layout gets its `children` as a snippet:

```json
{
	"caseId": "children-without-console-chat",
	"kind": "state",
	"evidence": { "lane": "node", "values": ["inside", 0], "throws": null },
	"ssr": {
		"pkgDir": "packages/reports",
		"componentFile": "packages/reports/src/routes/+layout.svelte",
		"props": {},
		"snippets": { "children": "<p class=\"kid\">inside</p>" },
		"modules": [
			{
				"file": "$app/state",
				"exports": { "page": { "url": { "pathname": "/analytics", "search": "" } } }
			}
		],
		"checks": [
			{ "kind": "text", "selector": "p.kid", "equals": "inside" },
			{ "kind": "count", "selector": "form", "equals": 0 }
		]
	}
}
```

- `props.data` is the page data as JSON: `"props": { "data": { "mock": true }, "form": null }`. Nothing runs `load` for the render; the row states the data.
- A page or layout that reads `page` from `$app/state` needs a stand-in for that module, as above: outside a real request SvelteKit has no page state and the read throws. List every name the rendered code imports from it. A plain object is enough for `page.url` when the code only reads `pathname` and `search`.
- A page that takes its services from Svelte context (`getContext`) is given them by replacing the module that reads the context, with `modules`.
- The limits of a node render row hold: no `onMount`, no effect, no click. A page whose `+layout.ts` says `ssr = false` can still be rendered here, as only that one file is rendered.

A `load` function is called with the members of the event the row gives as one object:

```json
{
	"caseId": "root-redirects-to-explorer",
	"kind": "state",
	"evidence": { "lane": "node", "values": [308, "/harness"], "throws": null },
	"invoke": {
		"pkgDir": "packages/reports",
		"file": "packages/reports/src/routes/+page.server.ts",
		"export": "load",
		"args": [],
		"expect": {
			"observe": [
				{ "value": "error.status", "equals": 308 },
				{ "value": "error.location", "equals": "/harness" }
			]
		}
	}
}
```

- Event members are written in `args`: `[{ "params": { "id": "7" }, "url": { "$url": "http://localhost/items/7" }, "fetch": { "$fake": "fetch" }, "parent": { "$fake": "parent" }, "setHeaders": { "$fake": "setHeaders" } }]`. A member the row leaves out is `undefined`.
- `fetch` is a fake whose reply resolves a `$response`: `{ "always": { "resolves": { "$response": { "json": { "name": "Seven" } } } }, "expectCalls": [["/api/items/7"]] }`. `parent` is a fake that resolves the parent data. Say `"await": true` for an `async` load.
- Returned data is judged with `returns` or `result` paths. A thrown `redirect(308, '/harness')` is read with `error.status` and `error.location`; a thrown `error(404, 'Gone')` with `error.status` and `error.body.message`.
- Give `pkgDir` when the file imports `$app/...`, `$env/...`, `$lib/...` or `./$types`. `$env` values come from the tester's worker, which runs with an almost empty environment: replace `$env/dynamic/private` with `modules` to state them.
- Form `actions` are not covered: an action needs `request.formData()`, and row data has no form body. Such a row stays `not-expressible`.

### Requiring a full proof

`--shadow <tasksDir> --units <ids> --require-all` exits 1 unless every row of every requested unit is `proven`. A requested unit that no task document names is added to the output with `"missing": true` and also fails the run, as does a unit without rows. Each failing unit is named on stderr. Every unit summary carries `verdicts`, the row counts keyed by verdict (`proven`, `refused`, `contract-defect`, `not-expressible`, `timeout`). `not-expressible` rows are the ones left to a fallback judge.
