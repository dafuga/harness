// @harness-uid u_j2uf7fipkp
import { seedRows } from './DesignFactory.query';
import assert from 'node:assert/strict';
import { compile } from 'svelte/compiler';
import { compose } from '../packages/engine/src/index';
import { assemble } from '../packages/engine/src/lib/development-tooling/runtime';
import { inventory, design } from '../packages/engine/src/lib/development-tooling/design';
import { plans } from './DesignFactory.plansView';
const { catalog } = design(inventory('packages/reports/src/components'), plans, '$shared/');
import { project } from './DesignFactory.plansFixture';
import { checkAccess } from '../packages/factory-runtime/src/workflows/factory-line/modules/checkAccess';
import { readHub } from '../packages/factory-runtime/src/workflows/factory-line/modules/readHub';
const access = checkAccess({ who: 'owner', allow: [{ kind: 'browser' }] });
const read = readHub({ cache: 'no-store' });
// Intentionally out of dependency order. Missing edges, cycles and wrong input kinds fail before execution.
const flow: Step[] = [
	{ id: 'summary', use: 'project', bind: { data: 'payload' } },
	{ id: 'payload', use: 'read', bind: { access: 'grant' } },
	{ id: 'grant', use: 'authorize', bind: {} }
];
function trialFactory(
	rows: unknown,
	actor: string | null = 'mock-owner',
	steps = flow,
	fail = false
) {
	let reads = 0;
	const permit = Symbol('allowed');
	const catalog: Record<string, Operation> = {
		authorize: {
			needs: {},
			produces: 'read-permit',
			run: () => {
				const decision = access(
					actor ? { actor: { id: actor }, kind: 'browser' } : null,
					'mock-owner'
				);
				if (!decision.allowed) throw Error('Refused: ' + decision.reason);
				return permit;
			}
		},
		read: {
			needs: { access: 'read-permit' },
			produces: 'records',
			run: async (args) => {
				if (args.access !== permit) throw Error('Access required');
				const response = await read('/mock/plans', {
					send: async () => {
						reads++;
						return Response.json(rows, { status: fail ? 503 : 200 });
					}
				});
				if (!response.ok) throw Error('Read failed: ' + response.status);
				return response.data;
			}
		},
		project: { needs: { data: 'records' }, produces: 'cards', run: ({ data }) => project(data) }
	};
	const pipeline = assemble(catalog, steps, 'summary');
	return {
		waves: pipeline.waves,
		reads: () => reads,
		run: async () => (await pipeline.run()) as ReturnType<typeof project>
	};
}

import type { Operation, Step } from '../packages/engine/src/index';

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
assert.throws(() => compose(catalog, [{ component: 'PlanCard' }]), /Missing input/);
assert.throws(
	() => compose(catalog, [{ component: 'ListRow', props: { typo: 'a' } }]),
	/Unknown input/
);
assert.throws(
	() => compose(catalog, [{ component: 'ListRow', props: { title: 'x()' } }]),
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
