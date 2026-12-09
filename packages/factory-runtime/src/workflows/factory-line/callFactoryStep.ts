// @harness-uid u_xjg6gtmol7
import type { FactoryStep } from '../../validators/factory-spec/FactorySpec.types';
import { FactoryLineError } from './FactoryLineError';
import type { FactoryCallContext, FactoryLineRun } from './factoryLineRun.types';
import type { FactoryStepOutcome } from './FactoryLineRunner.types';

/** One call of a step implementation: reserve spend, run under its timeout and the run's stop signal, settle. */
export async function callFactoryStep(
	run: FactoryLineRun,
	step: FactoryStep,
	context: FactoryCallContext
): Promise<FactoryStepOutcome> {
	const implementation = run.steps[step.id];
	if (!implementation) throw new FactoryLineError(`no implementation for step "${step.id}"`);
	const baseReserve = step.kind === 'ai' ? run.spec.budget.reserveBeforeCallUsd : 0;
	const rungCap = context.rung?.maxBudgetUsd;
	const reserveAmount = rungCap !== undefined ? Math.min(baseReserve, rungCap) : baseReserve;
	const reservation = run.ledger.reserve(reserveAmount);
	const { controller, unlink } = linkedController(run.controller.signal);
	try {
		const work = Promise.resolve().then(() =>
			implementation({
				...context,
				signal: controller.signal,
				waitForEvent: (name) => run.events.wait(name, controller.signal)
			})
		);
		const outcome = (await raceStep(run, step, work, controller)) ?? {};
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
	return run.stepTimeoutMs[step.id] ?? (step.kind === 'ai' ? step.ai.timeoutMs : undefined);
}

async function raceStep<T>(
	run: FactoryLineRun,
	step: FactoryStep,
	work: Promise<T>,
	controller: AbortController
): Promise<T> {
	const stopped = new Promise<never>((_, reject) => {
		controller.signal.addEventListener('abort', () => reject(controller.signal.reason), {
			once: true
		});
	});
	const timer = new AbortController();
	const timeoutMs = timeoutFor(run, step);
	if (timeoutMs !== undefined) {
		run.clock.sleep(timeoutMs, timer.signal).then(
			() =>
				controller.abort(
					new FactoryLineError(`step "${step.id}" timed out after ${timeoutMs} ms`, {
						retryable: true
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
