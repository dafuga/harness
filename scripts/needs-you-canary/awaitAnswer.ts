// @harness-uid u_ev64zvzg5l
import type {
	CanaryAsk,
	CanaryItem,
	CanaryOptions,
	CanaryOutcome as Outcome,
	CanaryWeb
} from './canary.types';
import { homeAnswerer, surfaceAnswerers, surfaceNames } from './canaryAsk';

const pollMs = 3000;
const appearMs = 120_000;
const reloadMs = 30_000;
const recordMs = 90_000;
const reviewMs = 600_000;
const overnight = 'held until';

const failed = (detail: string): Outcome => ({ state: 'failed', detail });

/** What the Tracker holds after the answer is what passes or fails a surface. */
export function judgeAnswer(item: CanaryItem, ask: CanaryAsk): Outcome {
	const label = ask.labels[ask.expected - 1];
	const actor = surfaceAnswerers[ask.surface];
	const { answer_origin: origin, answered_by: by, answer_option: option } = item;
	const timed = `answered_by=${by}, answer_origin=${origin ?? 'missing'}, answer_option=${option}, answered_at=${item.answered_at}`;
	const right = Number(option) === ask.expected && item.answer === label;
	if (!right) return failed(`expected option ${ask.expected}, read ${timed}`);
	if (origin)
		return by === homeAnswerer && origin === ask.surface
			? { state: 'passed', detail: timed }
			: failed(`expected Home source ${ask.surface}, read ${timed}`);
	if (by === homeAnswerer)
		return { state: 'unconfirmed', detail: `right option, ${timed}; Home source missing` };
	if (by === actor) return { state: 'passed', detail: timed };
	return failed(`expected ${actor}, read ${timed}`);
}

async function readAnswer(
	options: CanaryOptions,
	id: string,
	timeoutMs: number
): Promise<CanaryItem | null> {
	const end = options.clock.now() + timeoutMs;
	for (;;) {
		const item = await options.tracker(['show', id]);
		if (item.answered_at) return item;
		if (options.clock.now() >= end) return null;
		await options.clock.wait(pollMs);
	}
}

/**
 * Chief of Staff holds a new ask as a draft that no surface shows. Ask for its release once and
 * wait, so a surface's own time starts when the ask can be seen. Null once it can.
 */
export async function awaitRelease(
	options: CanaryOptions,
	id: string,
	ask: CanaryAsk
): Promise<Outcome | null> {
	let held = (await options.tracker(['show', id])).review_status;
	if (!held) return null;
	const message = `Release canary ${ask.marker}: please release test item ${id} unchanged now, so ${surfaceNames[ask.surface]} can be checked. TEST ONLY.`;
	await options.tracker(['alert', id, message]);
	options.log(`WAITING FOR CHIEF OF STAFF: ${message}`);
	const end = options.clock.now() + reviewMs;
	while (held) {
		if (held.startsWith(overnight))
			return { state: 'not-seen', detail: `the test ask is ${held}; run again after that` };
		if (options.clock.now() >= end) {
			const detail = `Chief of Staff did not release the test ask within ${reviewMs / 60_000} minutes`;
			return { state: 'not-seen', detail };
		}
		await options.clock.wait(pollMs);
		held = (await options.tracker(['show', id])).review_status;
	}
	return null;
}

export async function awaitTap(
	options: CanaryOptions,
	id: string,
	ask: CanaryAsk
): Promise<Outcome> {
	const timeout = options.tapTimeoutMs ?? 600_000;
	options.log(`WAITING FOR DANIEL: ${ask.question}`);
	const item = await readAnswer(options, id, timeout);
	if (!item)
		return { state: 'not-seen', detail: `no tap within ${Math.round(timeout / 60_000)} minutes` };
	const outcome = judgeAnswer(item, ask);
	const note = 'manual tap requested';
	return { ...outcome, detail: `${outcome.detail} (${note})` };
}

async function findRow(options: CanaryOptions, web: CanaryWeb, marker: string) {
	const start = options.clock.now();
	let loaded = start;
	for (;;) {
		const row = await web.row(marker);
		if (row?.length) return row;
		const now = options.clock.now();
		if (now - start >= appearMs) return row;
		if (now - loaded >= reloadMs) {
			await web.reload();
			loaded = now;
		}
		await options.clock.wait(pollMs);
	}
}

export async function answerOnWeb(
	options: CanaryOptions,
	web: CanaryWeb,
	id: string,
	ask: CanaryAsk
): Promise<Outcome> {
	const label = ask.labels[ask.expected - 1]!;
	const row = await findRow(options, web, ask.marker);
	if (!row) return failed('the test ask did not appear on the board in Needs you');
	if (!row.includes(label))
		return failed('the board answer dialog has no option buttons for the ask');
	if ((await options.tracker(['show', id])).answered_at)
		return failed('the ask was answered before the script pressed anything');
	if (!(await web.press(ask.marker, label)))
		return failed(`"${label}" could not be pressed in the board answer dialog`);
	const item = await readAnswer(options, id, recordMs);
	if (!item) return failed('the Tracker did not record an answer from the board answer dialog');
	return judgeAnswer(item, ask);
}
