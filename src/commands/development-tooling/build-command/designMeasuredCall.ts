// @harness-uid u_kw7hf3onif
import {
	ladderFrom,
	parseTrackerModelSpec
} from '../../../utils/agents-providers/parseTrackerModelSpec';
import { structuredDesignCall } from '../../../adapters/agents-providers/module-task-runner-adapter/structuredDesignCall';
import { parsePositiveIntegerEnvironmentValue } from '../../../adapters/agents-providers/module-task-runner-adapter/taskProcess';
import type { CallRequest, MeasuredCall } from './designMeasuredCall.types';
import type { DesignAnswer, DrawSession, ReferenceRung } from './designReferenceDrawing.types';

/** The limit of one model call: eight minutes, or HARNESS_DESIGN_CALL_MS milliseconds. */
const callMs = () =>
	parsePositiveIntegerEnvironmentValue(process.env.HARNESS_DESIGN_CALL_MS, 480_000);

/** What a run has spent so far: every drawing, inventory and review call that reported a cost. */
export function spentUsd(session: Pick<DrawSession, 'attempts' | 'reviews'>): number {
	const calls: { costUsd: number }[] = [...session.attempts, ...(session.reviews ?? [])];
	return calls.reduce((sum, call) => sum + call.costUsd, 0);
}

/**
 * One model call with what it took. A call that stops early reports no cost, so none is counted.
 * The call limit starts when the model does: the wait for a resource reservation is not counted.
 * The caller refuses a call first when the budget is used up; this only passes on what is left.
 */
export async function measuredCall(
	session: DrawSession,
	rung: ReferenceRung,
	request: CallRequest
): Promise<{ call: MeasuredCall; data: unknown }> {
	const selected = parseTrackerModelSpec(rung, ladderFrom());
	const started = performance.now();
	console.error(request.label + ' ' + selected.model + ' (' + selected.effort + ')');
	const call: MeasuredCall = {
		model: selected.model,
		effort: selected.effort,
		minutes: 0,
		costUsd: 0,
		outcome: 'passed'
	};
	let data: unknown;
	try {
		const result: DesignAnswer = await (session.call ?? structuredDesignCall)(session.cwd, {
			...selected,
			budget: session.budget - spentUsd(session),
			schema: request.schema,
			images: request.images,
			prompt: request.prompt,
			limitMs: callMs(),
			onAdmitted: (queuedMs) => (call.queuedMinutes = queuedMs / 60000)
		});
		Object.assign(call, {
			model: result.model ?? selected.model,
			costUsd: result.costUsd,
			usage: result.usage
		});
		data = result.data;
	} catch (error) {
		call.outcome = call.queuedMinutes === undefined ? 'not started' : 'call failed';
		call.reason = error instanceof Error ? error.message : String(error);
	}
	call.minutes = (performance.now() - started) / 60000;
	return { call, data };
}
