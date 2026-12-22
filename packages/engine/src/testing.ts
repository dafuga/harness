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

export interface Effects {
	write(path: string, value: unknown): void;
	trigger(factory: string): void;
	module(id: string): void;
	request(payload: unknown): void;
}
export type FactoryAdapter = (
	input: Record<string, unknown>,
	actor: string,
	effects: Effects
) => unknown;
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
