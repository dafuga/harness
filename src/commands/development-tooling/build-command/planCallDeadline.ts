// @harness-uid u_kw7hf3onif
import { ExpectedCliError } from '../../../core/errors';
import type { DeadlineCall, DeadlineOptions } from './planCallDeadline.types';
/** How long one plan model call may run once it is admitted, and how long it may wait for admission before that is said. */
const callMs = 360_000;
const noticeMs = 60_000;
/** How long a plan call may wait for its resource reservation: a day, so a loaded host delays a plan instead of ending it. */
export const planAdmissionWaitMs = 86_400_000;
const seconds = (ms: number) => Math.round(ms / 100) / 10 + ' s';
const positive = (value: string | undefined, fallback: number) =>
	value !== undefined && /^[1-9]\d*$/.test(value) ? Number(value) : fallback;
/** The limits of a plan call: the built-in ones, unless the environment sets other ones for a fixture. */
export function planCallLimits(env: Record<string, string | undefined> = process.env) {
	return {
		deadlineMs: positive(env.HARNESS_PLAN_CALL_MS, callMs),
		noticeMs: positive(env.HARNESS_PLAN_WAIT_NOTICE_MS, noticeMs)
	};
}
/** One try: its deadline starts when the call is admitted, and a long wait before that is reported once. Nothing is returned when the deadline passed. */
async function timed<T>(call: DeadlineCall<T>, options: DeadlineOptions) {
	const { stage, deadlineMs, report } = options;
	const stop = new AbortController();
	let limit: ReturnType<typeof setTimeout> | undefined;
	const waiting = setTimeout(() => {
		const wait = 'has waited over ' + seconds(options.noticeMs) + ' for a resource reservation';
		report(`Plan model: ${stage} ${wait}; its ${seconds(deadlineMs)} limit starts when it runs.`);
	}, options.noticeMs);
	const admitted = () => {
		clearTimeout(waiting);
		limit ??= setTimeout(() => stop.abort(), deadlineMs);
	};
	try {
		return { value: await call(stop.signal, admitted) };
	} catch (error) {
		if (!stop.signal.aborted) throw error;
		return undefined;
	} finally {
		clearTimeout(waiting);
		clearTimeout(limit);
	}
}
/**
 * Runs a plan model call under a deadline that counts only the time after admission. A call that
 * passes it is tried once more; a second one ends the plan with one line naming the stage.
 */
export async function withCallDeadline<T>(call: DeadlineCall<T>, options: DeadlineOptions) {
	const late = 'gave no answer within ' + seconds(options.deadlineMs) + ' of starting';
	const first = await timed(call, options);
	if (first) return first.value;
	options.report(`Plan model: ${options.stage} ${late}; trying it once more.`);
	const second = await timed(call, options);
	if (second) return second.value;
	throw new ExpectedCliError(
		`Plan model call ${options.stage} ${late}, twice. The plan stopped; its partial run folder is kept: ${options.run}`
	);
}
