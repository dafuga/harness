import assert from 'node:assert/strict';
import {
	FactoryFailure,
	testFactories,
	flowAdapter,
	type FactoryAdapter
} from '../src/lib/development-tooling/testing';

const test = {
	name: 'Approve',
	as: 'owner',
	input: { record: { active: false } },
	expect: {
		output: { ok: true },
		writes: [{ path: 'user.active', value: true }],
		triggers: ['Notify'],
		modules: ['accept'],
		requests: [{ action: 'approved' }]
	}
};
const denied = { name: 'No grant', as: 'guest', input: {}, expect: { error: 'Refused' } };
const suite = [
	{ name: 'Approval', tests: [test, { ...test, name: 'Isolated second run' }, denied] }
];
const approve: FactoryAdapter = (input, actor, effects) => {
	if (actor !== 'owner') throw new FactoryFailure('Refused');
	const record = input.record as { active: boolean };
	assert(!record.active);
	record.active = true;
	effects.write('user.active', true);
	effects.trigger('Notify');
	effects.module('accept');
	const request = { action: 'approved' };
	effects.request(request);
	request.action = 'later edit';
	return { ok: true };
};
const result = await testFactories(suite, { Approval: approve });
assert(result.passed && result.total === 3);
assert(!test.input.record.active);
const corrupt: FactoryAdapter = (input, actor, effects) => {
	approve(input, actor, effects);
	effects.write('role', 'unexpected-private-value');
	effects.trigger('Notify');
	effects.module('extra');
	effects.request({ private: 'unexpected-private-value' });
	return { ok: false };
};
const bad = await testFactories(suite, { Approval: corrupt });
assert(!bad.passed);
assert.deepEqual(bad.results[0]!.failed, ['output', 'writes', 'triggers', 'modules', 'requests']);
assert(!JSON.stringify(bad).includes('unexpected-private-value'));
const failure = (run: FactoryAdapter) =>
	testFactories([{ name: 'Approval', tests: [denied] }], { Approval: run });
assert(
	!(
		await failure(() => {
			throw Error('Refused');
		})
	).passed
);
assert(
	!(
		await failure(() => {
			throw new FactoryFailure('Different');
		})
	).passed
);
assert(!(await failure(() => ({ ok: true }))).passed);
assert.deepEqual(
	(
		await failure((_, __, effects) => {
			effects.write('role', true);
			throw new FactoryFailure('Refused');
		})
	).results[0]!.failed,
	['writes']
);
let invoked = false;
const registry = {
	Approval: () => {
		invoked = true;
	}
};
for (const invalid of [
	[],
	[...suite, ...suite],
	[...suite, { name: 'other', tests: [test] }],
	[{ name: 'Approval', tests: [test, test] }],
	[{ name: 'Approval', tests: [{ ...test, expect: {} }] }],
	[{ name: 'Approval', tests: [{ ...test, expect: { error: 'Refused', output: false } }] }],
	[{ name: 'Approval', tests: [{ ...test, expect: { output: {}, writse: [] } }] }]
]) {
	await assert.rejects(() => testFactories(invalid, registry));
}
assert(!invoked);
const spec = {
	flows: [{ name: 'run', steps: ['accept'] }],
	steps: [{ id: 'accept', inputs: ['record'], outputs: ['result'] }]
};
assert.throws(() => flowAdapter(spec, 'run', {}, 'result'));
const run = flowAdapter(
	spec,
	'run',
	{
		accept: (args) => {
			assert.deepEqual(Object.keys(args), ['record']);
			return { result: true, hidden: true };
		}
	},
	'result'
);
const extra = await testFactories(
	[
		{
			name: 'Approval',
			tests: [
				{ ...test, input: { record: 1, secret: 2 }, expect: { output: true, modules: ['accept'] } }
			]
		}
	],
	{ Approval: run }
);
assert.deepEqual(extra.results[0]!.failed, ['error']);
console.log(
	'Verified isolation, ordered effects, denial, unexpected work, invalid contracts, redaction and step boundaries.'
);

const { factoryRoute } = await import('../src/lib/development-tooling/routeParameters');
const bindings = [
	{ factory: 'Gateway', routes: ['/api/[...path]'], methods: ['GET', 'POST'] },
	{ factory: 'Detail', routes: ['/api/items/[id]'], methods: ['GET'] },
	{ factory: 'Recent', routes: ['/api/items/recent'], methods: ['GET'] }
];
const route = (path: string, method = 'GET') => factoryRoute(bindings, { path, method }).factory;
assert.equal(route('/api/items/recent'), 'Recent');
assert.equal(route('/api/items/:item'), 'Detail');
assert.equal(route('/api/other'), 'Gateway');
assert.throws(() => route('/api/items/recent', 'POST'));
assert.throws(() =>
	factoryRoute([...bindings, ...bindings], { path: '/api/items/:item', method: 'GET' })
);
