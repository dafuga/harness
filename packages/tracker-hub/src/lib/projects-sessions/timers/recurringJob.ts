import type { TrackerHubOperation } from '../../../models/projects-sessions/TrackerHub.types';
import { nextCronOccurrence } from './timerCron';
import type { RecurringContext, RecurringJobDeps, RecurringRow } from './timerInternals.types';
import type { RecurringRunIntent, TimerItem, TimerJobOutcome } from './timers.types';
import { defaultTrackerTimeZone, formatHubHlc, trackerIsoTime } from './timerTime';

const maxCatchUp = 1000;

/** Advance recurring schedules and emit one collapsed run intent after missed ticks. */
export async function runRecurringJob(
	deps: RecurringJobDeps,
	firstCounter = 0
): Promise<TimerJobOutcome> {
	const { sql, store, fence, sink, now } = deps;
	const generation = fence.workerGeneration('recurring', now);
	if (generation === undefined) {
		return { job: 'recurring', ran: false, effects: 0, nextAt: null };
	}
	let effects = 0;
	let nextAt: number | null = null;
	// Expiry edits already used the first counters at this tick's timestamp.
	let counter = firstCounter;
	for (const item of store.listItems()) {
		const schedule = activeRecurring(item);
		if (!schedule) continue;
		const result = await processRecurringItem({
			sql,
			store,
			fence,
			sink,
			item,
			schedule,
			generation,
			now,
			nextCounter: () => counter++
		});
		effects += result.emitted ? 1 : 0;
		nextAt = minTime(nextAt, result.nextAt);
	}
	return { job: 'recurring', ran: true, effects, nextAt };
}

async function processRecurringItem(
	ctx: RecurringContext
): Promise<{ emitted: boolean; nextAt: number | null }> {
	const previous = readRecurringRow(ctx.sql, ctx.item.id);
	const dueRaw = typeof ctx.item.state.due === 'string' ? ctx.item.state.due : '';
	const dueAt = dueRaw ? Date.parse(dueRaw) : NaN;
	if (Number.isFinite(dueAt) && dueAt > ctx.now) {
		if (previous?.spec !== ctx.schedule.spec) {
			writeRecurringRow(ctx.sql, ctx.item.id, ctx.schedule.spec, previous?.last_occurrence ?? null);
		}
		return { emitted: false, nextAt: dueAt };
	}
	const next = nextCronOccurrence(ctx.schedule.every, ctx.schedule.zone);
	if (!Number.isFinite(dueAt)) {
		return scheduleInitialDue(ctx, previous, dueRaw, next);
	}
	return emitRecurringOccurrence(ctx, previous, dueAt, next);
}

function scheduleInitialDue(
	ctx: RecurringContext,
	previous: RecurringRow | undefined,
	dueRaw: string,
	next: (after: number) => number
): { emitted: boolean; nextAt: number } {
	const scheduled = next(ctx.now);
	const iso = trackerIsoTime(scheduled);
	writeRecurringRow(ctx.sql, ctx.item.id, ctx.schedule.spec, previous?.last_occurrence ?? null);
	if (dueRaw !== iso) applyRecurringOp(ctx, { due: iso });
	return { emitted: false, nextAt: scheduled };
}

async function emitRecurringOccurrence(
	ctx: RecurringContext,
	previous: RecurringRow | undefined,
	dueAt: number,
	next: (after: number) => number
): Promise<{ emitted: boolean; nextAt: number | null }> {
	const caught = catchUpOccurrences(dueAt, ctx.now, next);
	const occurrence = trackerIsoTime(caught.at);
	const nextDue = trackerIsoTime(caught.following);
	const operation = `recurring|${ctx.item.id}|${occurrence}`;
	if (
		previous?.last_occurrence === occurrence ||
		ctx.fence.hasRecordedEffect('recurring', operation)
	) {
		writeRecurringRow(ctx.sql, ctx.item.id, ctx.schedule.spec, occurrence);
		return { emitted: false, nextAt: caught.following };
	}
	if (!ctx.fence.recordWorkerEffect('recurring', ctx.generation, operation, occurrence)) {
		return { emitted: false, nextAt: null };
	}
	writeRecurringRow(ctx.sql, ctx.item.id, ctx.schedule.spec, occurrence);
	applyRecurringOp(ctx, occurrenceFields(occurrence, nextDue, caught.missed));
	const intent: RecurringRunIntent = {
		operation,
		itemId: ctx.item.id,
		occurrence,
		nextDue,
		every: ctx.schedule.every,
		timeZone: ctx.schedule.zone,
		missed: caught.missed
	};
	await ctx.sink.enqueueRunIntent(intent);
	return { emitted: true, nextAt: caught.following };
}

function catchUpOccurrences(due: number, now: number, next: (after: number) => number) {
	const missed: string[] = [];
	let at = due;
	let following = next(at);
	while (following <= now && missed.length < maxCatchUp - 1) {
		missed.push(trackerIsoTime(at));
		at = following;
		following = next(at);
	}
	return { at, following, missed };
}

function occurrenceFields(
	occurrence: string,
	nextDue: string,
	missed: readonly string[]
): Record<string, unknown> {
	const fields: Record<string, unknown> = { occurrence, due: nextDue };
	if (missed.length) {
		fields.missed = missed.at(-1);
		fields['note+'] = `missed occurrence${missed.length > 1 ? 's' : ''}: ${missed.join(', ')}`;
	}
	return fields;
}

function applyRecurringOp(
	ctx: Pick<RecurringContext, 'store' | 'item' | 'now' | 'nextCounter'>,
	fields: Record<string, unknown>
): void {
	const hlc = formatHubHlc(ctx.now, ctx.nextCounter(), ctx.store.node);
	const op: TrackerHubOperation = {
		op_id: hlc,
		item_id: ctx.item.id,
		fields,
		hlc,
		node: ctx.store.node,
		actor: 'timer:recurring'
	};
	ctx.store.applyOps([op]);
}

function activeRecurring(
	item: TimerItem
): { every: string; zone: string; spec: string } | undefined {
	if (item.state.kind === 'reminder' || Number(item.state.schedule_never) === 1) return undefined;
	const status = String(item.state.status ?? 'open');
	if (status === 'done' || status === 'ignored') return undefined;
	const every = typeof item.state.every === 'string' ? item.state.every.trim() : '';
	if (!every) return undefined;
	const rawZone = typeof item.state.every_tz === 'string' ? item.state.every_tz.trim() : '';
	const zone = rawZone || defaultTrackerTimeZone;
	return { every, zone, spec: `${every}|${zone}` };
}

function readRecurringRow(sql: SqlStorage, itemId: string): RecurringRow | undefined {
	return sql
		.exec<RecurringRow>(
			'SELECT item_id, spec, last_occurrence FROM timer_recurring WHERE item_id = ?',
			itemId
		)
		.toArray()[0];
}

function writeRecurringRow(
	sql: SqlStorage,
	itemId: string,
	spec: string,
	lastOccurrence: string | null
): void {
	sql.exec(
		`INSERT INTO timer_recurring(item_id, spec, last_occurrence)
		 VALUES (?, ?, ?)
		 ON CONFLICT(item_id) DO UPDATE SET
		   spec = excluded.spec,
		   last_occurrence = excluded.last_occurrence`,
		itemId,
		spec,
		lastOccurrence
	);
}

function minTime(current: number | null, candidate: number | null): number | null {
	if (candidate === null) return current;
	if (current === null) return candidate;
	return Math.min(current, candidate);
}
