// @harness-uid u_p4n4j72hbz
import type {
	TrackerItemRecord,
	TrackerRunRecord,
	TrackerSources
} from '../project-overview/projectOverviewTracker.types';
import { isWithin, WEEK_MS } from '../project-overview/projectOverviewItems';
import type { GuardedSources, QuoteTest } from './hiddenGuard.types';
import { hiddenNames, quotes } from './hiddenNames';
import { shownItems } from './shownItems';

/** Hidden items and everything below them: a step of a private plan is private too. */
function hiddenIds(items: TrackerItemRecord[]): Set<string> {
	const shown = new Set(shownItems(items));
	const hidden = new Set(items.filter((item) => !shown.has(item)).map((item) => item.id));
	const steps = Map.groupBy(items, (item) => item.parent ?? '');
	// A set also visits what is added while it is walked.
	for (const id of hidden) for (const step of steps.get(id) ?? []) hidden.add(step.id);
	return hidden;
}

/** The item without any text that quotes a hidden one. A question is shown whole or not at all. */
function withoutQuotes(item: TrackerItemRecord, quoting: QuoteTest): TrackerItemRecord {
	const kept = (text?: string | null) => (quoting(text) ? null : text);
	const asked = [item.question, ...(item.options ?? []).flatMap((one) => [one.label, one.effect])];
	const hold = item.scheduleHold;
	return {
		...item,
		blocked_reason: kept(item.blocked_reason),
		area_claim: kept(item.area_claim),
		answer: kept(item.answer),
		notes_log: item.notes_log?.filter((note) => !quoting(note.text)),
		...(asked.some(quoting) && { question: null, options: undefined }),
		...(hold && quoting(hold.reason) && { scheduleHold: { ...hold, reason: 'On hold' } }),
		...(item.attachments && {
			attachments: item.attachments.filter((file) => !quoting(JSON.stringify(file)))
		})
	};
}

/** No list shows the notes of work finished over a week ago, and they are most of all text. */
function withoutOldNotes(item: TrackerItemRecord, now: number): TrackerItemRecord {
	const old = item.status === 'done' && !isWithin(item.updated_at, WEEK_MS, now);
	return old ? { ...item, notes_log: [] } : item;
}

/**
 * @pure Nothing about a deleted, sensitive, ignored, personal or family item may leave this
 * computer: not the item, its steps or its sessions, and no other text that names it by title or
 * id. Text that describes one in other words cannot be recognised.
 */
export function guardHidden(all: TrackerSources, now: number): GuardedSources {
	const ids = hiddenIds(all.items);
	const hidden = all.items.filter((item) => ids.has(item.id));
	const open = all.items.filter((item) => !ids.has(item.id));
	const secret = (item: TrackerItemRecord) => !item.deleted && item.status !== 'ignored';
	const hides = quotes(hiddenNames(hidden, open, (item) => (secret(item) ? 5 : 8)));
	// Work is not dropped for sharing words with an ignored or deleted item.
	const naming = quotes(hiddenNames(hidden.filter(secret), open, () => 5));
	const clean = (items: TrackerItemRecord[]) =>
		shownItems(items)
			.filter(({ id, parent, title }) => !ids.has(id) && !ids.has(parent ?? '') && !naming(title))
			.map((item) => withoutQuotes(item, hides));
	const items = clean(all.items.map((item) => withoutOldNotes(item, now)));
	const shown = new Set(items.map((item) => item.id));
	const cleanRuns = (runs: TrackerRunRecord[]) =>
		runs
			.filter((run) => shown.has(run.item_id))
			.map((run) => ({
				...run,
				failure_reason: hides(run.failure_reason) ? null : run.failure_reason,
				outcome: hides(run.outcome) ? null : run.outcome
			}));
	return { sources: { ...all, items, runs: cleanRuns(all.runs) }, clean, cleanRuns };
}
