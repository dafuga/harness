// @harness-uid u_xjg6gtmol7
import type { FactoryStep } from '../../validators/factory-spec/FactorySpec.types';
import type { FactoryPermissionGuard } from './FactoryPermissionGuard';
import { FactoryLineError } from './FactoryLineError';
import type { FactoryCallContext, FactoryLineRun } from './factoryLineRun.types';
import type { FactoryStepOutcome } from './FactoryLineRunner.types';

function reserveForStep(
	run: FactoryLineRun,
	step: FactoryStep,
	context: FactoryCallContext
): number {
	if (step.kind === 'ai') {
		const base = run.spec.budget.reserveBeforeCallUsd;
		const rungCap = context.rung?.maxBudgetUsd;
		return rungCap !== undefined ? Math.min(base, rungCap) : base;
	}
	if (step.kind === 'call-factory') {
		const modes = step.callFactory.modes;
		if (modes && modes.length === 1 && modes[0] === 'mock') return 0;
		const base = run.spec.budget.reserveBeforeCallUsd;
		const cap = step.callFactory.budgetUsd;
		return cap !== undefined ? Math.min(base, cap) : base;
	}
	return 0;
}

function mapSubFactoryInputs(
	step: Extract<FactoryStep, { kind: 'call-factory' }>,
	inputs: Record<string, unknown>
): Record<string, unknown> {
	const map = step.callFactory.inputMap;
	if (!map) return inputs;
	const mapped: Record<string, unknown> = { ...inputs };
	for (const [targetKey, sourceKey] of Object.entries(map)) {
		if (sourceKey in inputs) mapped[targetKey] = inputs[sourceKey];
	}
	return mapped;
}

function prepareCall(run: FactoryLineRun, step: FactoryStep, context: FactoryCallContext) {
	const replay = run.scriptedAi?.prepare(step, context);
	const implementation = replay?.implementation ?? run.steps[step.id];
	const subCaller = step.kind === 'call-factory' ? run.callFactory : undefined;
	if (!implementation && !subCaller) {
		throw new FactoryLineError(`no implementation for step "${step.id}"`);
	}
	const reservation = run.ledger.reserve(
		Math.max(replay?.costUsd ?? 0, reserveForStep(run, step, context))
	);
	return { implementation, subCaller, reservation, remaining: replay?.timeoutMs };
}

/** One call of a step implementation: reserve spend, run under its timeout and the run's stop signal, settle. */
export async function callFactoryStep(
	run: FactoryLineRun,
	step: FactoryStep,
	context: FactoryCallContext,
	guard: FactoryPermissionGuard
): Promise<FactoryStepOutcome> {
	const { implementation, subCaller, reservation, remaining } = prepareCall(run, step, context);
	const { controller, unlink } = linkedController(run.controller.signal);
	try {
		const work = Promise.resolve().then(() =>
			implementation
				? implementation({
						...context,
						step: globalThis.structuredClone(step),
						actions: guard.enter(controller.signal),
						signal: controller.signal,
						waitForEvent: (name) => run.events.wait(name, controller.signal)
					})
				: subCaller!({
						factory: (step as Extract<FactoryStep, { kind: 'call-factory' }>).callFactory.factory,
						flow: (step as Extract<FactoryStep, { kind: 'call-factory' }>).callFactory.flow,
						modes: (step as Extract<FactoryStep, { kind: 'call-factory' }>).callFactory.modes,
						budgetUsd: (step as Extract<FactoryStep, { kind: 'call-factory' }>).callFactory
							.budgetUsd,
						inputs: mapSubFactoryInputs(
							step as Extract<FactoryStep, { kind: 'call-factory' }>,
							context.inputs
						),
						signal: controller.signal
					})
		);
		const outcome = (await raceStep(run, step, work, { controller, remaining })) ?? {};
		run.ledger.settle(reservation, outcome.costUsd ?? 0);
		return outcome;
	} catch (error) {
		run.ledger.release(reservation);
		throw error;
	} finally {
		unlink();
		controller.abort(new FactoryLineError('step finished', { cancelled: true }));
	}
}

function timeoutFor(run: FactoryLineRun, step: FactoryStep): number | undefined {
	if (run.stepTimeoutMs[step.id] !== undefined) return run.stepTimeoutMs[step.id];
	if (step.kind === 'ai') return step.ai.timeoutMs;
	if (step.kind === 'call-factory') return step.callFactory.timeoutMs;
	return undefined;
}

async function raceStep<T>(
	run: FactoryLineRun,
	step: FactoryStep,
	work: Promise<T>,
	{ controller, remaining }: { controller: AbortController; remaining?: number }
): Promise<T> {
	const stopped = new Promise<never>((_, reject) => {
		controller.signal.addEventListener('abort', () => reject(controller.signal.reason), {
			once: true
		});
	});
	const timer = new AbortController();
	const timeoutMs = remaining ?? timeoutFor(run, step);
	if (timeoutMs !== undefined) {
		run.clock.sleep(timeoutMs, timer.signal).then(
			() =>
				controller.abort(
					new FactoryLineError(`step "${step.id}" timed out after ${timeoutMs} ms`, {
						retryable: remaining === undefined
					})
				),
			() => undefined
		);
	}
	try {
		return await Promise.race([work, stopped]);
	} finally {
		timer.abort();
	}
}

/** A per-call signal that also aborts when the run stops; unlink drops the run listener afterwards. */
function linkedController(parent: AbortSignal): { controller: AbortController; unlink(): void } {
	const controller = new AbortController();
	const follow = () => controller.abort(parent.reason);
	if (parent.aborted) follow();
	else parent.addEventListener('abort', follow, { once: true });
	return { controller, unlink: () => parent.removeEventListener('abort', follow) };
}
