// @harness-uid u_h2cj5iwl23
import type { CaseEvidence } from './assertionOperands';
import type { StepCase } from './stepAssemble';
import { factLines } from './stepFacts';
import type { RowFixture } from './stepFixture';
import { laneLines, laneSwitched } from './stepLane';
import { literalLines } from './stepLiterals';

export interface StepRow {
	title: string;
	arrange: string;
	call: string;
	assert: string;
	/** Advice from the contract author after this row could not be proven. Not part of the locked row. */
	guidance?: string;
	/** A multi-step browser check written as data by the contract author; the script runs it first. */
	fixture?: RowFixture | null;
}

export interface StepModule {
	unit: string;
	testPath: string;
	contract: unknown;
	behavior: unknown;
	guidance?: string;
	sources: { name: string; text: string }[];
	dependencies?: { name: string; text: string }[];
	references: { name: string; text: string }[];
}

const rules = [
	'You write ONE small piece of a Vitest contract test for an existing module. A script calls you once per piece, runs your piece, and tells you the exact result.',
	'The module source below is correct and read-only. Never ask for more context and never describe a plan: every reply must contain the requested code.',
	'Expected values are locked by the contract. Never change, drop, round or reword a locked value. When a run reports a different value, change the fixture, the arguments or the user action so the real module produces the locked value.',
	'Call the real module. Never compare a value to itself, never assert on a copy of the fixture, never stub the module under test.',
	'Imports are relative to the test file path given below. Copy import paths and fixture style from the reference test.',
	'In a Svelte component, `let input = $props()` (no braces) makes `input` the whole props object: pass its fields directly as props ({ base, scope, ... }), never wrapped as { input: {...} }.',
	'`expect` is Vitest\'s. Locator matchers (toHaveAttribute, toHaveText, toBeVisible, toHaveValue) do not exist: read the value first (await locator.getAttribute("href"), .textContent(), .isVisible(), .inputValue()) and assert it with toBe.',
	'A Node row renders a component with render() from svelte/server (or the reference test helper). That render is synchronous and happens once: effects, onMount and event handlers never run. {#await value} renders its pending branch when value is a promise and its :then branch when value is NOT a promise; :catch is never rendered. To reach the :then branch, make the fixture function return the plain value (() => "blob:a"), not a promise.',
	'A component row must render or mount the owned component and assert on what it drew. A body that only calls a helper, or copies an expression out of the source, is refused.',
	'A count of 0 (or an absent element) after an action is refused unless the SAME locator was first asserted present: const item = page.locator("li.account"); expect(await item.count()).toBe(1); await page.getByRole("button", { name: "Hide" }).click(); expect(await item.count()).toBe(0). When the element is absent from the start, also assert an element that IS drawn by the same render, so the probe is proven to look at the real output.',
	'Svelte hx-* atoms compile to native HTML (hx-p is <p>, hx-li is <li>, hx-span is <span>, hx-button is <button>, hx-nav is <nav>). Select native tags, classes, roles or data-harness-component attributes; never an hx-* tag.'
];

const helpers = [
	'Trusted helpers (already imported in the file when a row needs them):',
	'- await expectContractError(() => realCall(args), ErrorClass, "exact message") checks class, constructor and message of a thrown or rejected error. The first argument is a function; the helper awaits it.',
	'- Browser rows run inside browserCase(async ({ page, mount }) => { ...body... }). `page` is a Playwright Page. await mount(file, props, callbacks, options) mounts the real component in a real browser page. `file` is the path of the .svelte file from the package root, e.g. "src/components/x/Y.svelte".',
	'- mount `props` must be plain JSON (strings, numbers, booleans, arrays, objects). A function or a snippet inside props fails. Give function props and child content through the next two arguments instead:',
	'  - `callbacks`: names of function props to record, e.g. ["onroute", "workspace.navigate"] (a dotted name sets a function inside a props object). Read the recorded calls with await page.evaluate(() => (globalThis as any).contractCalls["onroute"]) which returns an array of argument arrays (one entry per call).',
	'  - `options.returns`: function props that must return a value, e.g. { returns: { href: "/base/x", "workspace.path": "/p/x" } }. Each is recorded like a callback and returns the given JSON value on every call.',
	'  - `options.resolves` and `options.rejects`: for a function prop the component awaits or calls .then on (it loads or sends something). { resolves: { "workspace.bridge.providers": [{ id: "a" }] } } answers every call with a promise of that JSON value; { rejects: { "workspace.bridge.startRun": "Provider offline" } } answers with a promise rejected by new Error("Provider offline"). Use `returns` only for a function whose plain value is used at once. The dotted name is the full path from the props object, e.g. "workspace.bridge.providers", never "bridge.providers".',
	'  - A prop that changes after mount: await page.evaluate(() => (globalThis as any).contractSetProp("host.scope.commit", "bbb")) replaces that one value on the live component (a dotted name reaches inside a props object and keeps everything else, recorded functions included). Call mount only once in a row: a second mount is a new component and proves nothing about a change.',
	'  - `options.snippets`: child content as HTML, e.g. { snippets: { children: "<option value=\\"a\\">A</option><option value=\\"b\\">B</option>" } }.',
	'  When the component hands its child content an object ({@render children(nav)}), an element of the snippet HTML can call one of that object\'s functions when clicked: <button data-contract-call="source" data-contract-args=\'[{"name":"Widget"},null,"$element"]\'>Open source</button> calls nav.source({ name: "Widget" }, undefined, thatButton). The arguments are JSON; null is passed as undefined and "$element" is the clicked element.',
	'  - `options.bindings`: names of two-way props (declared with $bindable, used as bind:value by a parent), e.g. { bindings: ["value"] }. Give each one a starting value in `props` ({ value: "" }); a two-way prop left undefined fails. After the user action read what the component wrote back: const bound = await page.evaluate(() => (globalThis as any).contractBound["value"]); expect(bound).toBe("b"). When a row is about a bound or selected value, assert this bound value; the DOM value alone does not prove the binding.',
	'  Example: await mount("src/components/Menu.svelte", { label: "Sort" }, ["onpick"], { returns: { href: "/x" }, snippets: { children: "<li>One</li>" } });',
	'- mount loads the case page (http://127.0.0.1:<port>/__contract_case) and renders the component inside <main id="contract-target">. Before mount the page is about:blank: history, location and storage calls fail there, so make them after mount. When the component reads the address as it starts, pass `options.path`, e.g. { path: "/explorer/branch/main?tab=tests" }: mount sets that address before the component starts. Never call waitForLoadState("networkidle"). Scope a locator that could also match the wrapper: page.locator("#contract-target main.hx-main").',
	'- A recorded call keeps its function arguments inside the page. To deliver an event to a listener the component registered through a recorded prop: await page.evaluate(() => (globalThis as any).contractCalls["bridge.onEvent"][0][0]({ type: "started" })).',
	'- A browser row must perform a real Playwright user action (await page.getByRole(...).click(), .fill(), .press(), .check(), .selectOption()) before it asserts. page.evaluate dispatching a synthetic event does not count. selectOption alone does not count either (Playwright sets the value from script): for a <select>, first await select.click() and then await select.selectOption("value").',
	'- Read browser values first, then assert: const text = await page.locator("p.note").textContent(); expect(text).toBe("locked value"); const n = await page.locator("li").count(); expect(n).toBe(2).',
	'- Server-rendered HTML carries extra scoped class names and comment markers: class="note svelte-1abc" and <!---->. Match a class with class="[^"]*\\bnote\\b[^"]*" and strip <!--...--> before comparing text.'
];

/** The cached module context shared by every step of one module. */
export function stepSystemPrompt(module: StepModule): string {
	return [
		...rules,
		'',
		...helpers,
		'',
		'Module: ' + module.unit,
		'Test file path: ' + module.testPath,
		'Contract: ' + JSON.stringify(module.contract),
		'Behavior notes: ' + JSON.stringify(module.behavior),
		...(module.guidance ? ['Fixture guidance (apply it): ' + module.guidance] : []),
		'',
		...module.sources.map(fileBlock('Module source (read-only)')),
		...(module.dependencies ?? []).map(
			fileBlock('Imported by the module (read-only; exact paths, patterns and messages live here)')
		),
		...module.references.map(
			fileBlock('Reference test (read-only; reuse its imports and fixtures)')
		)
	].join('\n');
}

function fileBlock(label: string) {
	return (file: { name: string; text: string }) =>
		'=== ' + label + ': ' + file.name + ' ===\n' + file.text + '\n=== end ' + file.name + ' ===';
}

/** Step 1: imports and shared fixtures only. */
export function setupPrompt(rows: StepRow[], top: string, failure?: StepFailure): string {
	return [
		'STEP: write the shared top of the test file. No test bodies in this step.',
		'Return `imports` (one complete import statement per entry) for the module under test and everything the rows below need, and `setup` (constants and small helper functions that build the fixtures; no test(, it( or describe( calls, no import statements).',
		'Keep helpers generic: a function that builds a valid default input and accepts overrides is better than one helper per row.',
		'These imports already exist; do not repeat them:',
		top,
		'Rows the later steps will write (arrange and call only):',
		...rows.map((row, index) => index + 1 + '. ' + row.arrange + ' -> ' + row.call),
		...failureLines(failure, 'setup')
	].join('\n');
}

export interface StepFailure {
	previous: string;
	diagnostic: string;
	attempt: number;
}

/** One row: the model returns only the statements inside that test. */
export function casePrompt(
	row: StepRow,
	test: StepCase,
	top: string,
	failure?: StepFailure,
	examples: { name: string; body: string }[] = []
): string {
	return [
		'STEP: write the body of ONE test: ' + JSON.stringify(test.name),
		'Return `body`: only the statements that go inside ' +
			wrapper(test) +
			'. Return `imports` only for names the file top below does not import yet (usually an empty list).',
		'Row title: ' + row.title,
		'Arrange: ' + row.arrange,
		'Call: ' + row.call,
		'Assert: ' + row.assert,
		...requirementLines(test.evidence, test.browser && !laneSwitched(test)),
		...laneLines(test),
		...literalLines(row),
		...(row.guidance
			? ['The contract author read the failed runs. Follow this: ' + row.guidance]
			: []),
		'File top already written (use these imports and helpers; do not redeclare them):',
		top,
		...exampleLines(examples),
		...failureLines(failure, 'body'),
		...factLines(row.assert, failure?.attempt)
	].join('\n');
}

function exampleLines(examples: { name: string; body: string }[]): string[] {
	if (!examples.length) return [];
	return [
		'',
		'Rows of this same file that the script ran and that PASSED. Build the fixture, mount and read values the way they do; change only what this row needs:',
		...examples.map((row) => '--- body of ' + JSON.stringify(row.name) + '\n' + row.body)
	];
}

function wrapper(test: StepCase): string {
	return test.browser
		? 'browserCase(async ({ page, mount }) => { HERE })'
		: 'test(name, async () => { HERE })';
}

/** The machine-checked requirements of one row, spelled out as literal lines to include. */
export function requirementLines(evidence: CaseEvidence | null, browser: boolean): string[] {
	const lines = ['The script checks this body for ALL of the following before it runs it:'];
	for (const value of evidence?.values ?? [])
		lines.push(
			'- an exact assertion with the locked literal ' +
				JSON.stringify(value) +
				' as the expected argument: expect(<real observed value>).toBe(' +
				JSON.stringify(value) +
				') (toEqual, toStrictEqual and toHaveLength also count; toContain and toMatch do not)'
		);
	if (evidence?.throws)
		lines.push(
			'- exactly this error check: await expectContractError(() => <the real call>, ' +
				evidence.throws.className +
				', ' +
				JSON.stringify(evidence.throws.message) +
				');'
		);
	if (browser)
		lines.push(
			'- await mount(...) of the real .svelte file, then at least one awaited Playwright action (click, fill, press, check, dblclick, tap, type) on a real element; selectOption needs a click on the same element first'
		);
	if (lines.length === 1)
		lines.push('- at least one expect(...) on a value the real module returned');
	return lines;
}

const observeLine =
	'If the result does not show WHY the value differs, do not guess: add ONE line before the failing expect that prints the raw value, e.g. console.log("OBSERVED", html) or console.log("OBSERVED", JSON.stringify(result)) or console.log("OBSERVED", await page.content()). Keep every required assertion. The script returns what was printed with the next result, and removes the print line once the row passes.';

function failureLines(failure: StepFailure | undefined, field: string): string[] {
	if (!failure) return [];
	return [
		'',
		'ATTEMPT ' +
			failure.attempt +
			' WAS RUN BY THE SCRIPT AND DID NOT PASS. Your previous ' +
			field +
			':',
		failure.previous,
		'Exact result from the script:',
		failure.diagnostic,
		observeLine,
		failure.attempt >= 2
			? 'Two attempts failed. Do not send the same code again. Re-read the module source for the branch this row exercises and build the fixture differently. Return the complete corrected ' +
				field +
				'.'
			: 'Fix only what the result reports. Return the complete corrected ' + field + '.'
	];
}
