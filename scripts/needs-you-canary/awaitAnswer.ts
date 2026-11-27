// @harness-uid u_ev64zvzg5l
import type {
	CanaryAsk,
	CanaryItem,
	CanaryOptions,
	CanaryOutcome as Outcome,
	CanaryWeb,
	LiveCanaryAsk
} from './canary.types';
import { surfaceAnswerers } from './canaryAsk';

const pollMs = 3000;
const appearMs = 120_000;
const reloadMs = 30_000;
const recordMs = 90_000;

export function answerWindowMs(options: CanaryOptions, scriptedWeb: boolean): number {
	return scriptedWeb ? appearMs + recordMs : (options.tapTimeoutMs ?? 600_000);
}

const failed = (detail: string): Outcome => ({ state: 'failed', detail });

/** What the Tracker holds after the answer is what passes or fails a surface. */
export function judgeAnswer(item: CanaryItem, ask: CanaryAsk): Outcome {
	const label = ask.labels[ask.expected - 1];
	const actor = surfaceAnswerers[ask.surface];
	const read = `answered_by=${item.answered_by}, answer_option=${item.answer_option}`;
	const right =
		item.answered_by === actor &&
		Number(item.answer_option) === ask.expected &&
		item.answer === label;
	if (right) return { state: 'passed', detail: `${read}, answered_at=${item.answered_at}` };
	return failed(`expected ${actor} and option ${ask.expected}, read ${read}`);
}

async function readAnswer(
	options: CanaryOptions,
	id: string,
	end: number
): Promise<CanaryItem | null> {
	for (;;) {
		const item = await options.tracker(['show', id]);
		if (item.answered_at) return Date.parse(item.answered_at) <= end ? item : null;
		const remaining = end - options.clock.now();
		if (remaining <= 0) return null;
		await options.clock.wait(Math.min(pollMs, remaining));
	}
}

export async function awaitTap(options: CanaryOptions, live: LiveCanaryAsk): Promise<Outcome> {
	const { id, ask, deadline } = live;
	const item = await readAnswer(options, id, deadline);
	if (!item)
		return {
			state: 'not-seen',
			detail:
				'no authoritative answer by the deadline, delivery of this ask to the device is unconfirmed'
		};
	const outcome = judgeAnswer(item, ask);
	const note = 'tapped by hand; answered_by names the write path, not the device';
	return { ...outcome, detail: `${outcome.detail} (${note})` };
}

async function findRow(options: CanaryOptions, web: CanaryWeb, live: LiveCanaryAsk) {
	const end = live.deadline - recordMs;
	let loaded = options.clock.now();
	for (;;) {
		const row = await web.row(live.ask.marker);
		if (row?.length) return row;
		const now = options.clock.now();
		if (now >= end) return row;
		if (now - loaded >= reloadMs) {
			await web.reload();
			loaded = now;
		}
		await options.clock.wait(Math.min(pollMs, end - now));
	}
}

export async function answerOnWeb(
	options: CanaryOptions,
	web: CanaryWeb,
	live: LiveCanaryAsk
): Promise<Outcome> {
	const { id, ask, deadline } = live;
	const label = ask.labels[ask.expected - 1]!;
	const row = await findRow(options, web, live);
	if (!row) return failed('the test ask did not appear in "Blocked - needs you"');
	if (!row.includes(label)) return failed('the needs-you row has no option buttons for the ask');
	if ((await options.tracker(['show', id])).answered_at)
		return failed('the ask was answered before the script pressed anything');
	if (options.clock.now() >= deadline)
		return failed('the answer window closed before the script pressed the option');
	if (!(await web.press(ask.marker, label))) return failed(`"${label}" could not be pressed`);
	const item = await readAnswer(options, id, Math.min(deadline, options.clock.now() + recordMs));
	if (!item) return failed('the Tracker did not record an answer to the press on the row');
	return judgeAnswer(item, ask);
}
