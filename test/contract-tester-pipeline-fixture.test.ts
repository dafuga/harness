import { afterAll, beforeAll, expect, test } from 'vitest';
import { runBrowserLaneRow } from '../scripts/contract-tester/browserRowRoute';
import { fixtureToBrowserSpec } from '../scripts/contract-tester/pipelineFixture';
import type { LockedRow } from '../scripts/contract-tester/shadowTypes';
import { fixtureHost, writeFixtures, type FixtureSet } from './support/contractBrowserFixtures';

// One component, written twice: correct, and with every behaviour a row reads broken.
const kit = (wrong: boolean) => `<script>
	let { label = 'Kit', value = $bindable('x'), onpick, onenter } = $props();
	const wrong = ${wrong};
	let typed = $state('');
	let open = $state(false);
	function pick() {
		onpick?.(wrong ? 'b' : 'a');
		if (wrong) onpick?.('b');
		open = !wrong;
	}
	function next() {
		if (wrong) history.replaceState(null, '', '/kit/wrong');
		else history.pushState(null, '', '/kit/next');
	}
</script>
<h2 title={wrong ? undefined : label}>{wrong ? label + '!' : label}</h2>
<span class="item"></span>{#if wrong}<span class="item"></span>{/if}
<button onclick={pick}>Pick</button>
{#if open}<p class="panel">Open</p>{/if}
<input aria-label="Name" value={typed} oninput={(e) => (typed = wrong ? e.currentTarget.value.toUpperCase() : e.currentTarget.value)} onkeydown={(e) => { if (e.key === 'Enter' && !wrong) onenter?.(typed); }} />
{#if wrong}<select aria-label="Choice" value={value}><option value="x">x</option><option value="y">y</option></select>
{:else}<select aria-label="Choice" bind:value><option value="x">x</option><option value="y">y</option></select>{/if}
<button onclick={next}>Next</button>
`;

let fx: FixtureSet;
let host: ReturnType<typeof fixtureHost>;
const UNIT = 'fixture.kit';

beforeAll(() => {
	fx = writeFixtures({ 'Kit.svelte': kit(false), 'KitWrong.svelte': kit(true) });
	host = fixtureHost({ [UNIT]: [fx.file('Kit.svelte'), fx.file('KitWrong.svelte')] });
});

afterAll(async () => {
	await host?.close();
	fx?.cleanup();
});

const t = { role: null, name: null, selector: null };
const act = (step: Record<string, unknown>) => ({ ...t, value: null, ...step });
const read = (step: Record<string, unknown>) => ({ ...t, of: null, ...step });
const pickClick = act({ do: 'click', role: 'button', name: 'Pick' });
const nextClick = act({ do: 'click', role: 'button', name: 'Next' });
const records = [
	{ prop: 'onpick', how: 'records', value: null },
	{ prop: 'onenter', how: 'records', value: null }
];

/** One row per read kind; together they use every action kind (click, fill, press, select). */
const CASES: Array<[string, unknown[], Record<string, unknown>[], Record<string, unknown>]> = [
	['count', [], [], read({ read: 'count', selector: '.item', expect: 1 })],
	['text', [], [], read({ read: 'text', selector: 'h2', expect: 'Kit' })],
	['attribute', [], [], read({ read: 'attribute', selector: 'h2', of: 'title', expect: 'Kit' })],
	[
		'value',
		[],
		[act({ do: 'fill', role: 'textbox', name: 'Name', value: 'Ada' })],
		read({ read: 'value', role: 'textbox', name: 'Name', expect: 'Ada' })
	],
	['visible', [], [pickClick], read({ read: 'visible', selector: '.panel', expect: true })],
	['calls', records, [pickClick], read({ read: 'calls', of: 'onpick', expect: 1 })],
	[
		'lastCallFirstArgument',
		records,
		[pickClick],
		read({ read: 'lastCallFirstArgument', of: 'onpick', expect: 'a' })
	],
	[
		'press',
		records,
		[act({ do: 'press', role: 'textbox', name: 'Name', value: 'Enter' })],
		read({ read: 'calls', of: 'onenter', expect: 1 })
	],
	[
		'bound',
		[],
		[act({ do: 'select', role: 'combobox', name: 'Choice', value: 'y' })],
		read({ read: 'bound', of: 'value', expect: 'y' })
	],
	['path', [], [nextClick], read({ read: 'path', expect: '/kit/next' })],
	['historyAdded', [], [nextClick], read({ read: 'historyAdded', expect: 1 })]
];

function row(file: string, [caseId, answers, actions, check]: (typeof CASES)[number]): LockedRow {
	const fixture = {
		file,
		props: JSON.stringify({ value: 'x' }),
		answers,
		bindings: caseId === 'bound' ? ['value'] : [],
		children: null,
		path: '/kit/start',
		actions,
		checks: [check]
	};
	const evidence = { lane: 'browser' as const, values: [check.expect], throws: null };
	return { caseId, kind: 'state', arrange: '', call: '', assert: '', evidence, fixture };
}

test('every fixture read and action kind is proven on the correct component', async () => {
	for (const c of CASES) {
		const res = await runBrowserLaneRow(host, UNIT, row(fx.file('Kit.svelte'), c));
		expect({ caseId: c[0], verdict: res.verdict, reason: res.reason }).toMatchObject({
			verdict: 'proven'
		});
	}
}, 60_000);

test('every fixture read and action kind is refused on the wrong component', async () => {
	for (const c of CASES) {
		const res = await runBrowserLaneRow(host, UNIT, row(fx.file('KitWrong.svelte'), c));
		expect({ caseId: c[0], verdict: res.verdict }).toEqual({ caseId: c[0], verdict: 'refused' });
	}
}, 60_000);

test('fixture fields that cannot be mapped exactly are not-expressible, naming the field', () => {
	const base = row('packages/reports/src/components/Select.svelte', CASES[0]).fixture as Record<
		string,
		unknown
	>;
	const gap = (patch: Record<string, unknown>) => {
		const res = fixtureToBrowserSpec({ ...base, ...patch });
		return res.ok ? 'mapped' : res.reason;
	};
	expect(gap({})).toBe('mapped');
	expect(gap({ actions: [act({ do: 'hover', selector: 'h2' })] })).toContain('actions[0].do');
	expect(
		gap({ checks: [read({ read: 'count', role: 'button', selector: 'b', expect: 1 })] })
	).toContain('checks[0]');
	expect(gap({ checks: [read({ read: 'count', selector: 'b', expect: '1' })] })).toContain(
		'checks[0].expect'
	);
	expect(gap({ props: '[1]' })).toContain('props');
	expect(gap({ answers: [{ prop: 'x', how: 'throws', value: null }] })).toContain('answers[0].how');
	expect(gap({ extra: true })).toContain('unsupported key');
	expect(gap({ file: 'src/Thing.svelte' })).toContain('fixture.file');
});
