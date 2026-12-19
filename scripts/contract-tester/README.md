# Experimental contract tester: call, CLI, transition, flow-replay and failure lanes

The shared judge for non-visual modules. A case file holds inputs and exact expected results
recorded from a reviewed contract. The tester runs them against the owned source with no model
calls. External boundaries are scripted fakes (MOCK) and timers run on a deterministic fake clock,
so a run makes no paid or network calls and never waits for real wall-clock time. Each run reports
a SHA-256 `judgeHash` of the case file alongside recorded provider `callLog` and `clockLog`
evidence.

## Run a call case against one unit

Save a case file that lists the one unit. This one judges `function.case`:

```json
{
	"schemaVersion": 1,
	"modules": [
		{
			"unit": "function.case",
			"cases": [
				{
					"id": "kebab",
					"kind": "call",
					"target": { "source": "src/helpers/strings/case.ts", "export": "toKebabCase" },
					"input": { "args": [{ "value": "Hello world" }] },
					"expect": { "value": "hello-world" }
				}
			]
		}
	]
}
```

Run it from the repository root, with Bun and the pinned dependencies:

```sh
bun scripts/contract-tester.ts --experimental one-unit.json
```

The report is JSON on stdout with a verdict per case: `pass`, `fail`, `invalid` (the target
could not be prepared) or `timeout` (15 seconds per module). Exit 0 means every case passed, 1
means some did not, 2 means the input or setup was refused. `--workers 1..8` runs modules in
parallel and `--repeat 1..20` repeats them. Each module job runs in its own child process.

## Case format

`modules` lists active registry units, each with unique case IDs. `target.source` must be a file
the unit owns, `target.export` an export it owns, and `export` or `export.method` a declared
operation. Record expectations before running the implementation. Keep a mismatch until the
contract owner says whether the contract or the code is wrong.

| Kind          | Inputs                                                                                                                              | Exact expectation                                                                                           |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `call`        | `target`, `input.args` (or `input.fixture`, a name in the file's `fixtures`), `construct` for an instance method or `access: "get"` | JSON `value`, `{ "undefined": true }`, or `throws` with the error `class`, `message` and `source`           |
| `cli`         | The owned Commander registration `target` and `argv`, with `construct` for an instance registration                                 | `exit`, `stdout` and `stderr`                                                                               |
| `transition`  | `target`, `from`, `event`, optional `args`, optional `clock` (`startMs`, `advanceMs`) for timer-driven transitions                  | `{ "state": …, "allowed": true }`, `{ "refused": true, "throws": … }`, or `{ "refused": true, "state": … }` |
| `flow-replay` | `target`, optional `construct` and `clock`, ordered `steps` (each with `args`, optional `target`/`advanceMs`, and `expect`)         | Per-step exact outcome, full fake transcript, and optional `expectOrder`                                    |
| `failure`     | `fault` (`error`, `timeout`, or `duplicate`), `target`, `input`, optional `repeat` (defaults to 2 for `duplicate`), and `fakes`     | Exact outcome under injected error, fake-clock timeout, or duplicate delivery                               |

An argument is `{ "value": … }`, `{ "undefined": true }`, `{ "fake": "<provider unit>" }`,
`{ "clock": true }` or `{ "workspace": "empty-git" }` (an empty Git repository in a temporary directory).

## Reusable fake providers and fake clock

`fakeProvider.ts` (`createScriptedFakeProviders`) and `fakeClock.ts` (`createFakeClock`) have no
Harness catalog dependency and can be imported directly by any repository's tests. `fakes` is the
ordered transcript of dependency calls: `provider` (a unit this unit depends on), `operation`
(declared by that provider), exact `args`, and `expect` (a `value`, `undefined`, a built-in error
to throw, or `{ "timeout": { "message": …, "afterMs": … } }`). A missing, extra, changed or
out-of-order call fails the case. Every recorded call is returned in `callLog` (and clock events in
`clockLog`) in the case result. Only dependencies the callable accepts can be faked. Direct imports
that do I/O need an injection boundary first. Run trusted source only: the worker is a child
process, not a sandbox.

## Proof

`test/contract-tester-mutation.test.ts` shows that both lanes refuse wrong modules.
[The recorded rows](../../test/support/contract-tester/pilot.json) judge 16 real units:

```sh
bun scripts/contract-tester.ts --experimental --workers 4 test/support/contract-tester/pilot.json
```

34 of 35 pass. `relay.service.device-revocation/revoke-and-notify` is a kept mismatch: its
recorded contract starts at `removeDevice`, and the source first looks up the device.

## Not on this branch

The browser, type, server-render, shadow-task and coverage lanes of pull request 738, and the
later `invoke` rows, are kept in its archived branches under `refs/archive/`.
