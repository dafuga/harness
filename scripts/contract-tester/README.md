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
