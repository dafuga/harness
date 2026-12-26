import type { Effects, FactoryAdapter } from './testing.types';
export type { Effects, FactoryAdapter } from './testing.types';
// The host registers trusted adapters. JSON supplies scenarios and expectations only.
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';

const name = z.string().trim().min(1).max(140);
const list = z.array(name).max(512).default([]);
const expected = z
	.strictObject({
		output: z.json().optional(),
		error: name.optional(),
		writes: z
			.array(z.strictObject({ path: name, value: z.json() }))
			.max(512)
			.default([]),
		triggers: list,
		modules: list,
		requests: z.array(z.json()).max(512).default([])
	})
	.refine(
		(x) => (x.output !== undefined) !== (x.error !== undefined),
		'Specify either output or error'
	);
const scenario = z.strictObject({
	name,
	as: name,
	input: z.record(z.string(), z.json()),
	expect: expected
});
const suite = z.strictObject({ name, tests: z.array(scenario).min(1).max(128) });
export const contracts = z
	.array(suite)
	.min(1)
	.max(128)
	.superRefine((suites, ctx) => {
		const unique = (names: string[]) => new Set(names).size === names.length;
		if (
			!unique(suites.map((s) => s.name)) ||
			suites.some((s) => !unique(s.tests.map((t) => t.name)))
		)
			ctx.addIssue({ code: 'custom', message: 'Duplicate factory or test name' });
	});

export class FactoryFailure extends Error {
	constructor(readonly code: string) {
		super(code);
	}
}

// Each invocation receives a new input, recorder and fixture from the trusted adapter.
// Only labels are returned to the CLI. Never include user data or thrown messages in receipts.
export async function testFactories(raw: unknown, registry: Record<string, FactoryAdapter>) {
	const suites = contracts.parse(raw);
	for (const s of suites)
		if (!Object.hasOwn(registry, s.name) || typeof registry[s.name] !== 'function')
			throw Error('Unregistered test factory: ' + s.name);
	const results: { factory: string; name: string; passed: boolean; failed: string[] }[] = [];
	for (const suite of suites)
		for (const test of suite.tests) {
			const writes: { path: string; value: unknown }[] = [],
				triggers: string[] = [],
				modules: string[] = [],
				requests: unknown[] = [];
			const effects: Effects = {
				write: (path, value) => writes.push({ path, value: structuredClone(value) }),
				trigger: (id) => triggers.push(id),
				module: (id) => modules.push(id),
				request: (value) => requests.push(structuredClone(value))
			};
			const failed: string[] = [];
			try {
				const output = await registry[suite.name]!(structuredClone(test.input), test.as, effects);
				if (test.expect.error !== undefined || !isDeepStrictEqual(output, test.expect.output))
					failed.push('output');
			} catch (error) {
				if (
					!(error instanceof FactoryFailure) ||
					!test.expect.error ||
					test.expect.error !== error.code
				)
					failed.push('error');
			}
			const actual = { writes, triggers, modules, requests };
			for (const key of ['writes', 'triggers', 'modules', 'requests'] as const)
				if (!isDeepStrictEqual(actual[key], test.expect[key])) failed.push(key);
			results.push({ factory: suite.name, name: test.name, passed: failed.length === 0, failed });
		}
	return { passed: results.every((r) => r.passed), total: results.length, results };
}

// A catalog flow runs in its declared order. No step can read undeclared inputs or supply extra outputs.
export function flowAdapter(
	spec: {
		flows: { name: string; steps: string[] }[];
		steps: { id: string; inputs: string[]; outputs: string[] }[];
	},
	flowName: string,
	steps: Record<string, FactoryAdapter>,
	result: string
) {
	const flow = spec.flows.find((f) => f.name === flowName);
	if (!flow?.steps.length || new Set(flow.steps).size !== flow.steps.length)
		throw Error('Invalid flow');
	const sequence = flow.steps.map((id) => {
		const step = spec.steps.find((s) => s.id === id);
		if (!step || !Object.hasOwn(steps, id) || typeof steps[id] !== 'function')
			throw Error('Missing step ' + id);
		return step;
	});
	if (!sequence.at(-1)!.outputs.includes(result)) throw Error('Invalid flow output');
	return async function run(input: Record<string, unknown>, actor: string, effects: Effects) {
		const values = new Map(Object.entries(input));
		for (const step of sequence) {
			if (step.inputs.some((key) => !values.has(key))) throw Error('Missing step input');
			effects.module(step.id);
			const args = Object.fromEntries(step.inputs.map((k) => [k, values.get(k)]));
			const output = await steps[step.id]!(args, actor, effects);
			if (
				!output ||
				typeof output !== 'object' ||
				!isDeepStrictEqual(Object.keys(output).sort(), [...step.outputs].sort())
			)
				throw Error('Unexpected step output');
			for (const [key, value] of Object.entries(output)) values.set(key, value);
		}
		return values.get(result);
	};
}

// Exercise every registered operation on every page, including operations a
// page must never forward. The adapter reports the actual downstream request.
export async function testPageOperations(
	pages: Record<
		string,
		{
			queries: readonly string[];
			write: readonly string[];
			writeFields?: Record<string, readonly string[]>;
		}
	>,
	operations: Record<string, { method: string; path: string }>,
	fixtures: { public: Record<string, readonly string[]>; targets: Record<string, string> },
	dispatch: FactoryAdapter
) {
	const results = [];
	for (const [page, policy] of Object.entries(pages)) {
		const tests = Object.entries(operations).flatMap(([operation, { method, path }]) => {
			const target = fixtures.targets[operation] ?? path.replace(/:[a-zA-Z]+/g, 'sample');
			const allowed = (method === 'GET' ? policy.queries : policy.write).includes(operation);
			return ['session', 'guest'].map((actor) => {
				const forward =
					allowed && (actor === 'session' || fixtures.public[page]?.includes(operation) === true);
				const field = policy.writeFields?.[operation]?.[0];
				const payload = field
					? field.split('.').reduceRight<unknown>((value, key) => ({ [key]: value }), true)
					: { example: 1 };
				const body = method === 'GET' ? '' : JSON.stringify(payload);
				return {
					name: [page, operation, actor].join(' '),
					as: actor,
					input: { page, operation, method, target, body },
					expect: {
						output: forward ? 200 : null,
						requests: forward ? [{ method, target, body, redirect: 'manual' }] : []
					}
				};
			});
		});
		for (let i = 0; i < tests.length; i += 128) {
			const run = await testFactories([{ name: 'dispatch', tests: tests.slice(i, i + 128) }], {
				dispatch
			});
			results.push(...run.results);
		}
	}
	if (!results.length) throw Error('No page operations to test');
	return { passed: results.every((row) => row.passed), total: results.length, results };
}

// State names are resolved against the host's component registry, never as
// executable module paths from a design file.
export async function testRenderedStates(
	raw: unknown,
	render: (name: string, props?: Record<string, unknown>, fixture?: string) => Promise<string>
) {
	const states = z
		.record(
			z.string().regex(/^[A-Za-z]\w*$/),
			z.strictObject({
				component: z
					.string()
					.regex(/^[A-Za-z]\w*$/)
					.optional(),
				props: z.record(z.string(), z.json()).optional(),
				fixture: name.optional(),
				counts: z.record(name, z.number().int().nonnegative()).default({}),
				before: z.array(z.tuple([name, name])).default([]),
				contains: z.array(name).default([]),
				excludes: z.array(name).default([])
			})
		)
		.parse(raw);
	const results = [];
	for (const [component, state] of Object.entries(states)) {
		if (
			!state.contains.length &&
			!state.excludes.length &&
			!state.before.length &&
			!Object.keys(state.counts).length
		)
			throw Error('Missing state expectations: ' + component);
		const html = await render(state.component ?? component, state.props, state.fixture);
		results.push({
			state: component,
			passed:
				Object.entries(state.counts).every(
					([value, count]) => html.split(value).length - 1 === count
				) &&
				state.before.every(([a, b]) => html.includes(a) && html.indexOf(a) < html.indexOf(b)) &&
				state.contains.every((value) => html.includes(value)) &&
				state.excludes.every((value) => !html.includes(value))
		});
	}
	if (!results.length) throw Error('No component states registered');
	return { total: results.length, passed: results.every((r) => r.passed), results };
}
