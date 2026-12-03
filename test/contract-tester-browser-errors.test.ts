import { afterAll, beforeAll, expect, test } from 'vitest';
import type { BrowserRowSpec } from '../scripts/contract-tester/browserRowTypes';
import { fixtureHost, writeFixtures, type FixtureSet } from './support/contractBrowserFixtures';

// Expected page errors are judged on the real object in the page: exact class, name and message.
const go = (body: string) => `<button onclick={() => { ${body} }}>Go</button>\n`;
const SOURCES = {
	'Thrower.svelte': go("throw new TypeError('bad input');"),
	'FakeType.svelte': go("const e = new Error('bad input'); e.name = 'TypeError'; throw e;"),
	'MountThrow.svelte': `<script>
	let { fail = true } = $props();
	// svelte-ignore state_referenced_locally
	if (fail) throw new RangeError('no mount');
</script>
`,
	'ModuleClass.svelte': `<script module>
	export class SaveError extends Error {
		name = 'SaveError';
	}
</script>
${go("throw new SaveError('x');")}`,
	'FakeSave.svelte': `<script module>
	export class SaveError extends Error {
		name = 'SaveError';
	}
</script>
${go("const e = new Error('x'); e.name = 'SaveError'; throw e;")}`
};

let fx: FixtureSet;
let host: ReturnType<typeof fixtureHost>;
const UNIT = 'fixture.errors';

beforeAll(() => {
	fx = writeFixtures(SOURCES);
	host = fixtureHost({ [UNIT]: Object.keys(SOURCES).map((name) => fx.file(name)) });
});

afterAll(async () => {
	await host?.close();
	fx?.cleanup();
});

function clickGo(name: string): BrowserRowSpec {
	return {
		pkgDir: 'packages/reports',
		componentFile: fx.file(name),
		actions: [{ kind: 'click', target: { role: 'button', name: 'Go' } }],
		checks: []
	};
}

const verdict = async (spec: BrowserRowSpec, throws: unknown) =>
	(await host.runRow(UNIT, 'case', spec, { lane: 'browser', throws })).verdict;

test('a page error proves locked throws only with the real built-in class and exact message', async () => {
	expect(await verdict(clickGo('Thrower.svelte'), 'TypeError: bad input')).toBe('proven');
	expect(await verdict(clickGo('Thrower.svelte'), 'TypeError: wrong message')).toBe('refused');
	expect(await verdict(clickGo('Thrower.svelte'), 'RangeError: bad input')).toBe('refused');
	// Right name string on the wrong class.
	expect(await verdict(clickGo('FakeType.svelte'), 'TypeError: bad input')).toBe('refused');
	const counted: BrowserRowSpec = {
		...clickGo('Thrower.svelte'),
		checks: [{ kind: 'count', target: { role: 'button', name: 'Go' }, equals: 1 }]
	};
	const unexpected = await host.runRow(UNIT, 'case', counted, { lane: 'browser', values: [1] });
	expect(unexpected.verdict).toBe('refused');
});

test('a mount failure and a module-exported error class are checked in the page', async () => {
	const mount: BrowserRowSpec = {
		pkgDir: 'packages/reports',
		componentFile: fx.file('MountThrow.svelte'),
		renderOnly: true,
		checks: []
	};
	expect(await verdict(mount, 'RangeError: no mount')).toBe('proven');
	expect(await verdict(mount, 'RangeError: other')).toBe('refused');
	expect(await verdict(mount, 'Error: no mount')).toBe('refused');
	const saveError = { name: 'SaveError', message: 'x' };
	expect(await verdict(clickGo('ModuleClass.svelte'), saveError)).toBe('proven');
	expect(await verdict(clickGo('ModuleClass.svelte'), { ...saveError, message: 'y' })).toBe(
		'refused'
	);
	expect(await verdict(clickGo('FakeSave.svelte'), saveError)).toBe('refused');
});
