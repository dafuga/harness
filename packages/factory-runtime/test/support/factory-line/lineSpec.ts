import type {
	FactoryParallelGroup,
	FactorySpec,
	FactoryStep
} from '../../../src/validators/factory-spec/FactorySpec.types';
import type { LineStepInput } from './lineSpec.types';

/** A minimal valid factory around the given steps, for runner tests. */
export function lineSpec(
	steps: LineStepInput[],
	options: { groups?: FactoryParallelGroup[]; maxRunUsd?: number; reserveUsd?: number } = {}
): FactorySpec {
	return {
		schemaVersion: 1,
		name: 'TestLine',
		summary: 'Runner test line.',
		context: { app: 'test', environment: 'mock', actsFor: 'tester', readableData: [] },
		budget: { maxRunUsd: options.maxRunUsd ?? 10, reserveBeforeCallUsd: options.reserveUsd ?? 0 },
		permissions: [],
		parallelGroups: options.groups,
		steps: steps.map(
			(step) =>
				({
					kind: 'code',
					summary: step.id,
					inputs: [],
					outputs: [],
					placement: 'server',
					mock: { mode: 'noop' },
					...step
				}) as FactoryStep
		),
		interface: { inputs: [], outputs: [], errors: [] },
		states: { initial: 'a', terminal: ['a'], nodes: [], transitions: [] },
		flows: [],
		failures: [],
		data: []
	};
}

export function aiStep(
	id: string,
	timeoutMs: number,
	extra: LineStepInput = { id }
): LineStepInput {
	return {
		...extra,
		id,
		kind: 'ai',
		ai: {
			model: 'claude-haiku-5-5',
			effort: 'low',
			fallbackOrder: [],
			promptFile: 'prompt.md',
			tools: [],
			spendCap: { perRunUsd: 1, perMinuteUsd: 1 },
			timeoutMs,
			validationCheck: { name: 'shape', mode: 'shape' }
		}
	} as LineStepInput;
}

/** A promise you can settle from outside, for steps that must stay running. */
export function deferred<T = void>() {
	let resolve!: (value: T) => void;
	let reject!: (error: unknown) => void;
	const promise = new Promise<T>((res, rej) => {
		resolve = res;
		reject = rej;
	});
	return { promise, resolve, reject };
}

/** Drains every pending microtask by waiting one real macrotask; the runner itself does no I/O. */
export async function flush(times = 1): Promise<void> {
	for (let i = 0; i < times; i += 1)
		await new Promise((resolve) => globalThis.setTimeout(resolve, 0));
}
