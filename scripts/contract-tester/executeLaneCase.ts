import { isDeepStrictEqual } from 'node:util';
import { assertCall, bindMember, callable, type PreparedTarget } from './callable';
import type { BoundFailure, FlowReplayCase, TransitionCase } from './caseSchema.types';
import type { FakeClock } from './fakeClock';
import type { fakeDependencies } from './fakeDependencies';

export interface LaneContext {
	fakes: ReturnType<typeof fakeDependencies>;
	clock: FakeClock;
	workspace?: string;
}

export async function executeTransitionCase(
	prepared: PreparedTarget,
	test: TransitionCase,
	context: LaneContext
): Promise<void> {
	if (test.clock?.advanceMs !== undefined) {
		await context.clock.advanceAsync(test.clock.advanceMs);
	}
	const args = test.args
		? context.fakes.args(test.args, context.workspace)
		: [test.from, test.event];
	const expect =
		'throws' in test.expect ? { throws: test.expect.throws } : { value: test.expect.state };
	await assertCall(() => prepared.invoke(...args), expect);
}

export async function executeFlowReplayCase(
	prepared: PreparedTarget,
	test: FlowReplayCase,
	context: LaneContext
): Promise<void> {
	for (const step of test.steps) {
		if (step.advanceMs !== undefined) {
			await context.clock.advanceAsync(step.advanceMs);
		}
		const invoke = await resolveStepCallable(prepared, test.target, step.target);
		const args = context.fakes.args(step.args, context.workspace);
		await assertCall(() => invoke(...args), step.expect);
	}
	if (test.expectOrder) {
		const actual = context.fakes.callLog().map(({ provider, operation }) => ({
			provider,
			operation
		}));
		if (!isDeepStrictEqual(actual, test.expectOrder)) {
			throw new Error('Recorded provider call order differs from expected order.');
		}
	}
}

export async function executeFailureCase(
	prepared: PreparedTarget,
	test: BoundFailure,
	context: LaneContext
): Promise<void> {
	if (test.fault === 'error' && !test.fakes.some((fake) => 'throws' in fake.expect)) {
		throw new Error('Failure lane with fault "error" requires a throwing fake interaction.');
	}
	if (test.fault === 'timeout' && !test.fakes.some((fake) => 'timeout' in fake.expect)) {
		throw new Error('Failure lane with fault "timeout" requires a timeout fake interaction.');
	}
	const runs = test.repeat ?? (test.fault === 'duplicate' ? 2 : 1);
	for (let index = 0; index < runs; index++) {
		const args = context.fakes.args(test.args, context.workspace);
		if (index < runs - 1) {
			await prepared.invoke(...args);
		} else {
			await assertCall(() => prepared.invoke(...args), test.expect);
		}
	}
}

async function resolveStepCallable(
	prepared: PreparedTarget,
	base: FlowReplayCase['target'],
	override: FlowReplayCase['steps'][number]['target']
): Promise<(...args: unknown[]) => unknown> {
	if (!override) return prepared.invoke;
	const sameInstance =
		override.method &&
		prepared.receiver !== undefined &&
		override.source === base.source &&
		override.export === base.export &&
		override.access !== 'static';
	if (sameInstance && override.method) {
		return bindMember(prepared.receiver, override.method, override.access);
	}
	return callable(override);
}
