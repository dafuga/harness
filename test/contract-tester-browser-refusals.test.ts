import { afterAll, beforeAll, expect, test } from 'vitest';
import type { BrowserRowSpec } from '../scripts/contract-tester/browserRowTypes';
import {
	fixtureHost,
	repoRoot,
	writeFixtures,
	type FixtureSet
} from './support/contractBrowserFixtures';
import { createBrowserRowHost } from '../scripts/contract-tester/browserRowHost';

// Each fixture is wrong in exactly one way; the browser lane must never call it proven.
const SOURCES = {
	'Saved.svelte': '<button>Saved!</button><p>Saved!</p>\n',
	'Late.svelte': `<script>
	let shown = $state(false);
</script>
<button onclick={() => setTimeout(() => (shown = true), 150)}>Go</button>
{#if shown}<p>Done</p>{/if}
`,
	'LateError.svelte': `<button onclick={() => setTimeout(() => { throw new Error('late boom'); }, 100)}>Go</button>\n`,
	'Spin.svelte': `<script>
	let { spin = true } = $props();
	// svelte-ignore state_referenced_locally
	while (spin) {
		/* a component stuck in a loop */
	}
</script>
<p>never</p>
`,
	'Throws.svelte': `<script>
	let { fail = true } = $props();
	// svelte-ignore state_referenced_locally
	if (fail) throw new Error('Request timeout while saving');
</script>
`,
	'Callback.svelte': `<script>
	let { onsave } = $props();
</script>
<button onclick={() => onsave?.('x')}>Save</button>
`
};

let fx: FixtureSet;
let host: ReturnType<typeof fixtureHost>;
const UNIT = 'fixture.refusals';

beforeAll(() => {
	fx = writeFixtures(SOURCES);
	host = fixtureHost({ [UNIT]: Object.keys(SOURCES).map((name) => fx.file(name)) });
});

afterAll(async () => {
	await host?.close();
	fx?.cleanup();
});

function spec(name: string, extra: Partial<BrowserRowSpec>): BrowserRowSpec {
	return { pkgDir: 'packages/reports', componentFile: fx.file(name), checks: [], ...extra };
}

const run = (s: BrowserRowSpec, values: unknown[]) =>
	host.runRow(UNIT, 'case', s, { lane: 'browser', values });

test('defect 1: role names and text match exactly, so "Save" never matches "Saved!"', async () => {
	const role = spec('Saved.svelte', {
		renderOnly: true,
		checks: [{ kind: 'count', target: { role: 'button', name: 'Save' }, equals: 1 }]
	});
	expect((await run(role, [1])).verdict).toBe('refused');
	const text = spec('Saved.svelte', {
		renderOnly: true,
		checks: [{ kind: 'count', target: { text: 'Save' }, equals: 1 }]
	});
	expect((await run(text, [1])).verdict).toBe('refused');
	const exact = spec('Saved.svelte', {
		renderOnly: true,
		checks: [{ kind: 'count', target: { role: 'button', name: 'Saved!' }, equals: 1 }]
	});
	expect((await run(exact, [1])).verdict).toBe('proven');
});

test('defect 4: a row cannot prove a unit by mounting a file the unit does not own', async () => {
	const foreign = fixtureHost({ 'fixture.other': [fx.file('Callback.svelte')] });
	try {
		const row = spec('Saved.svelte', {
			renderOnly: true,
			checks: [{ kind: 'count', target: { role: 'button', name: 'Saved!' }, equals: 1 }]
		});
		const res = await foreign.runRow('fixture.other', 'case', row, {
			lane: 'browser',
			values: [1]
		});
		expect(res.verdict).toBe('contract-defect');
		const unknown = await foreign.runRow('fixture.unknown', 'case', row, {
			lane: 'browser',
			values: [1]
		});
		expect(unknown.verdict).toBe('contract-defect');
	} finally {
		await foreign.close();
	}
	// Default ownership comes from specification/units: Select does not own HarnessShell.
	const real = createBrowserRowHost(repoRoot);
	const shell = 'packages/reports/src/components/explorer-ui/HarnessShell.svelte';
	const res = await real.runRow('reports.component.select', 'case', {
		pkgDir: 'packages/reports',
		componentFile: shell,
		props: { base: '/' },
		renderOnly: true,
		checks: [{ kind: 'count', target: { selector: 'main' }, equals: 1 }]
	});
	await real.close();
	expect(res.verdict).toBe('contract-defect');
});

test('defect 5: absent states must hold through a settle window; late page errors are caught', async () => {
	const click = { kind: 'click' as const, target: { role: 'button', name: 'Go' } };
	const hidden = spec('Late.svelte', {
		actions: [click],
		checks: [{ kind: 'visible', target: { text: 'Done' }, equals: false }]
	});
	expect((await run(hidden, [false])).verdict).toBe('refused');
	const none = spec('Late.svelte', {
		actions: [click],
		checks: [{ kind: 'count', target: { text: 'Done' }, equals: 0 }]
	});
	expect((await run(none, [0])).verdict).toBe('refused');
	const shown = spec('Late.svelte', {
		actions: [click],
		checks: [{ kind: 'visible', target: { text: 'Done' }, equals: true }]
	});
	expect((await run(shown, [true])).verdict).toBe('proven');
	const lateError = spec('LateError.svelte', {
		actions: [click],
		checks: [{ kind: 'count', target: { role: 'button', name: 'Go' }, equals: 1 }]
	});
	const res = await run(lateError, [1]);
	expect(res.verdict).toBe('refused');
	expect(res.reason).toContain('late boom');
});

test('defect 6: a looping mount hits a real deadline; a "timeout" message is not a timeout', async () => {
	const spinHost = fixtureHost(
		{ [UNIT]: [fx.file('Spin.svelte'), fx.file('Saved.svelte')] },
		{ mountTimeoutMs: 2_000 }
	);
	try {
		const started = Date.now();
		const spin = spec('Spin.svelte', {
			renderOnly: true,
			checks: [{ kind: 'count', target: { text: 'never' }, equals: 1 }]
		});
		const res = await spinHost.runRow(UNIT, 'spin', spin, { lane: 'browser', values: [1] });
		expect(res.verdict).toBe('timeout');
		expect(res.stage).toBe('mount');
		expect(Date.now() - started).toBeLessThan(15_000);
		const after = spec('Saved.svelte', {
			renderOnly: true,
			checks: [{ kind: 'count', target: { role: 'button', name: 'Saved!' }, equals: 1 }]
		});
		const next = await spinHost.runRow(UNIT, 'after', after, { lane: 'browser', values: [1] });
		expect(next.verdict).toBe('proven');
	} finally {
		await spinHost.close();
	}
	const throws = spec('Throws.svelte', {
		renderOnly: true,
		checks: [{ kind: 'count', target: { selector: 'p' }, equals: 0 }]
	});
	const res = await run(throws, [0]);
	expect(res.verdict).toBe('refused');
}, 40_000);

test('defect 7: a check on a callback the row never registered is a contract defect', async () => {
	const click = { kind: 'click' as const, target: { role: 'button', name: 'Save' } };
	const unregistered = spec('Callback.svelte', {
		actions: [click],
		checks: [{ kind: 'callCount', name: 'onSave', equals: 0 }]
	});
	expect((await run(unregistered, [0])).verdict).toBe('contract-defect');
	const registered = spec('Callback.svelte', {
		callbacks: ['onsave'],
		actions: [click],
		checks: [
			{ kind: 'callCount', name: 'onsave', equals: 1 },
			{ kind: 'lastCallFirstArgument', name: 'onsave', equals: 'x' }
		]
	});
	expect((await run(registered, [1, 'x'])).verdict).toBe('proven');
});
