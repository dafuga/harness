import { seedRows } from './querySpike';
import assert from 'node:assert/strict';
import { compile } from 'svelte/compiler';
import { compose } from '../packages/engine/src/index.ts';
import { assemble } from '../packages/engine/src/runtime.ts';
import { inventory, design } from '../packages/engine/src/design.ts';
import { plans } from './plansSpikeView';
const { catalog } = design(inventory('packages/reports/src/components'), plans, '$shared/');
import { trialFactory, flow } from './plansSpikeFixture';
import type { Operation, Step } from '../packages/engine/src/index.ts';

const foreign = {
	Frame: { source: './Frame.svelte', props: [], slots: ['aside'] },
	Badge: { source: './Badge.svelte', props: ['tone'], required: ['tone'] }
};
const view = compose(foreign, [
	{
		component: 'Frame',
		slots: {
			aside: [
				{
					component: 'Badge',
					props: { tone: 'style.color' },
					each: { from: 'items', key: 'id' },
					when: 'visible'
				}
			]
		}
	}
]);
assert.match(view, /tone=\{row1.style.color\}/);
compile(view, { generate: 'client' });
assert.throws(() => compose(catalog, [{ component: 'Unknown' }]), /Unknown component/);
assert.throws(() => compose(catalog, [{ component: 'ItemCard' }]), /Missing input/);
assert.throws(
	() => compose(catalog, [{ component: 'StatusLabel', props: { typo: 'a' } }]),
	/Unknown input/
);
assert.throws(
	() => compose(catalog, [{ component: 'Meter', props: { label: 'x()' } }]),
	/Invalid name/
);
assert.throws(
	() => compose(catalog, [{ component: 'EmptyMessage', slots: { wrong: [] } }]),
	/Unknown input/
);

const row = seedRows([
	{
		id: 'a',
		p: 'Demo',
		m: 'Model',
		t: 'Example',
		s: 'needs',
		d: 'Read only',
		st: [
			['First', 1],
			['Second', 0]
		]
	}
])[0]!;
const run = trialFactory([row]);
assert.deepEqual(run.waves, [['grant'], ['payload'], ['summary']]);
const result = await run.run();
assert.deepEqual([run.reads(), result.waiting, result.cards[0]?.percent], [1, 1, 50]);
for (const actor of [null, 'someone-else']) {
	const refused = trialFactory([row], actor);
	await assert.rejects(refused.run(), /Refused/);
	assert.equal(refused.reads(), 0);
}
const unavailable = trialFactory([], 'mock-owner', flow, true);
await assert.rejects(unavailable.run(), /503/);
assert.equal(unavailable.reads(), 1);
const bad = trialFactory([{}]);
await assert.rejects(bad.run(), /invalid_type/);
const change = (patch: Partial<Step>) =>
	trialFactory(
		[],
		'mock-owner',
		flow.map((step) => (step.id === 'payload' ? { ...step, ...patch } : step))
	);
assert.throws(() => change({ bind: {} }), /Missing input/);
assert.throws(() => change({ use: 'typo' }), /Unknown operation/);
assert.throws(() => change({ bind: { access: 'missing' } }), /unknown-dependency/);
assert.throws(() => change({ bind: { access: 'summary' } }), /cycle/);
assert.throws(() => change({ id: 'grant' }), /duplicate-id/);
assert.throws(
	() =>
		trialFactory(
			[],
			'mock-owner',
			flow.map((s) => (s.id === 'summary' ? { ...s, bind: { data: 'grant' } } : s))
		),
	/Wrong source/
);

// A separate fan-out and join, with no Hub components, permissions, or plan records.
const arithmetic: Record<string, Operation> = {
	six: { needs: {}, produces: 'count', run: () => 6 },
	two: { needs: {}, produces: 'count', run: () => 2 },
	ratio: {
		needs: { top: 'count', base: 'count' },
		produces: 'number',
		run: (a) => Number(a.top) / Number(a.base)
	}
};
const calc = assemble(
	arithmetic,
	[
		{ id: 'total', use: 'ratio', bind: { top: 'a', base: 'b' } },
		{ id: 'b', use: 'two', bind: {} },
		{ id: 'a', use: 'six', bind: {} }
	],
	'total'
);
assert.deepEqual(calc.waves, [['a', 'b'], ['total']]);
assert.equal(await calc.run(), 3);
console.log(
	'Composition, access-before-read, invalid plans, failed reads and independent graph passed'
);
