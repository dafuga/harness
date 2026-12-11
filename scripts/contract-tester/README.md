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
	"caseId": "account-default-absent",
	"evidence": { "lane": "node", "values": [0, false], "throws": null },
	"ssr": {
		"pkgDir": "packages/desktop",
		"componentFile": "packages/desktop/src/components/projects-sessions/nav-bar/NavBar.svelte",
		"props": { "workspace": { "name": "Demo" } },
		"snippets": { "children": "<span>inside</span>" },
		"checks": [
			{ "kind": "count", "selector": "div.account", "equals": 0 },
			{ "kind": "hasClass", "selector": "header", "name": "with-account", "equals": false }
		]
	}
}
```

- `pkgDir` is the package folder of the component; `componentFile` is a source file the unit owns, repo-relative. `props` is plain JSON (no functions). `snippets` maps a snippet prop name to HTML text; leave it out when the component takes none.
- Check kinds: `count` (number of elements matching the selector), `text` (exact trimmed text of the one matching element), `attr` (`name`, `equals` a string, or `null` for an absent attribute), `hasAttr` (`name`, `equals` true or false), `hasClass` (`name`, `equals` true or false).
- Selectors: tag, `.class`, `#id`, `[attr]`, `[attr="value"]` and the other attribute operators, compounds, descendant and child combinators, and comma lists. Anything else is `not-expressible`.
- Every check yields one observed value, in order. `evidence.values` must be exactly that list: here `[0, false]`.
- A component that throws while rendering is decided against `evidence.throws` (`{ "className", "message" }`, real class and exact message).
- A row that needs a click, typing, a callback or a two-way prop is a browser row, not a node render row.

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
- `answers`: a function prop and what it does: `records` (only counts calls), `returns`, `resolves` (`value` is JSON text), `rejects` (`value` is the error message).
- `actions`: `click`, `fill`, `press`, `select`, each on a target given by `role` + `name`, or by `selector`.
- `checks` `read`: `count`, `text`, `attribute` (`of` names it; `expect: null` means absent), `value`, `visible`, `calls` (`of` names the recorded prop), `lastCallFirstArgument`, `bound` (`of` names the two-way prop), `path`, `historyAdded`. `expect` is a string, number, boolean or null and is compared exactly.

In `--shadow` mode, a row with `evidence.lane: "browser"` is decided from its structured `browser` spec, or else from the contract pipeline's `fixture` (mapped by `pipelineFixture.ts`). A fixture field that cannot be mapped exactly makes the row `not-expressible`, and the reason names the field. A row whose fixture is `null` is `not-expressible`.

- The row may mount only a source file its unit owns (`owns.source` in `specification/units/<id>.json`). Any other file is a `contract-defect`.
- Role names and text match exactly. A text, value or attribute read must match exactly one element.
- Each check is polled until it matches, up to the step deadline. All checks must then keep matching for a settle window (500 ms by default). A state that changes a moment later is therefore refused.
- Page errors are read after the checks and the settle window.
- Mount, each action and each check have a real deadline. `timeout` comes only from a typed deadline or a Playwright `TimeoutError`, never from error text. An action target that never renders is refused.
- A check on a callback or binding that the row never registered is a `contract-defect`.
- Components under `packages/desktop` are mounted by that package's Vite config. That config provides the `$desktop`, `$shared` and `$reports` aliases and SvelteKit's `$app/*` modules.

## Call rows

In `--shadow` mode, the call lane decides a node row only from its `invoke` field. It never reads `arrange`, `call` or `assert`. `invoke` describes one judged call (a function, a constructor or a method) as plain JSON. The call runs in a fresh child process per row, so rows share no module state. The tester rejects unknown keys (`not-expressible`). Module mocks and command-line rows are not supported; such rows stay `not-expressible`.

| Field       | Meaning                                                                                                                                                                                                                                                                                               |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `file`      | Repository-relative path of the module, exactly as listed in the unit's `owns.source`. Any other file is a `contract-defect`. Svelte files cannot be loaded (`not-expressible`).                                                                                                                      |
| `export`    | Name of an export of `file` (`default` for the default export). A missing export is `refused`.                                                                                                                                                                                                        |
| `construct` | Optional list of constructor arguments. When present, `export` is a class and is built with `new Export(...construct)`.                                                                                                                                                                               |
| `method`    | Optional method name. With `construct` it is called on the new instance. Without `construct` it is called on the export itself (a static method or a member of an exported object). With `construct` and no `method`, the construction is the judged call: give no `args` and expect only a `throws`. |
| `args`      | List of arguments of the judged call. Default `[]`.                                                                                                                                                                                                                                                   |
| `await`     | `true` when the call returns a promise; the settled value or the rejection is judged. Default `false`: a call that returns a promise is `refused`.                                                                                                                                                    |
| `fakes`     | Optional map from a name to a scripted fake function (see below).                                                                                                                                                                                                                                     |
| `prepare`   | Optional ordered list of calls made before the judged call. Each step has a `name` and its own `file`, `export`, `construct`, `method`, `args` and `await`. Its result is kept under `name`. `file` must belong to the unit or to a unit listed in its `dependencies`.                                |
| `expect`    | What must happen: at least one of `returns`, `throws` and `observe` (see below).                                                                                                                                                                                                                      |
| `timeoutMs` | Optional deadline from 100 to 60000, default 10000. A call still running at the deadline (an endless loop or a promise that never settles) is stopped and the row is `timeout`.                                                                                                                       |

Values (`construct`, `args`, replies and expectations) are plain JSON. An object with exactly one of these keys stands for a value JSON cannot hold:

- `{ "$fake": "name" }`: the fake function `name`. It can be an argument or a field of an object, for example a constructor option.
- `{ "$ref": "name" }` or `{ "$ref": "name.path.0" }`: the result of the prepare step `name`, or a property path into it.
- `{ "$undefined": true }`: `undefined`.
- `{ "$bytes": [1, 2, 255] }`: a `Uint8Array`.
- `{ "$date": "2026-01-01T00:00:00.000Z" }`: a `Date`.

Each fake has exactly one of `replies` and `always`, and optionally `expectCalls`:

- `replies`: a list; the first entry answers the first call, and so on. A call after the last entry makes the row `refused`.
- `always`: one reply that answers every call.
- A reply is one of `{ "returns": value }`, `{ "resolves": value }` (a resolved promise), `{ "returnsArg": 0 }` (returns its own argument at that index), `{ "throws": error }` and `{ "rejects": error }` (a rejected promise). `error` is `{ "class", "message" }` for `new Class(message)` or `{ "class", "construct": [...] }` for `new Class(...construct)`, with an optional `file` as in `expect.throws`.
- `expectCalls`: the exact list of argument lists the fake must receive, one per call, in order. A different number of calls or a different argument makes the row `refused`. `[]` means the fake must not be called. Without `expectCalls` the calls are not checked. Calls made during `prepare` count.

`expect` fields:

- `returns`: the exact result, by deep strict equality. An extra key, a missing key or a key whose value is `undefined` makes the row `refused`.
- `throws`: `{ "class", "message" }` with an optional `file`. The thrown value must be an instance of exactly that class (not a subclass, and not another error that only carries its name) and have exactly that message. The class is the export named `class` of `file` when given (a file of the unit or of a unit in its `dependencies`), otherwise of one of the unit's own source files, otherwise a built-in such as `Error` or `TypeError`.
- `observe`: a list of `{ "value": path, "equals": value }`. A path is `result`, `result.user.0.id`, `error.message`, `fakes.<name>.callCount` or `fakes.<name>.calls.<call>.<argument>.<path>` (indexes start at 0). An optional `test` turns the value into `true` or `false` first: `"defined"`, `"nonEmptyString"` or `{ "equalTo": value }`.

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

### Requiring a full proof

`--shadow <tasksDir> --units <ids> --require-all` exits 1 unless every row of every requested unit is `proven`. A requested unit that no task document names is added to the output with `"missing": true` and also fails the run, as does a unit without rows. Each failing unit is named on stderr. Every unit summary carries `verdicts`, the row counts keyed by verdict (`proven`, `refused`, `contract-defect`, `not-expressible`, `timeout`). `not-expressible` rows are the ones left to a fallback judge.
