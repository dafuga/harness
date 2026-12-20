import { isTrackerAwaitingAnswer } from '../../../../../../src/utils/projects-sessions/isTrackerAwaitingAnswer';
import {
	describeTrackerScheduleHold,
	trackerScheduleHold
} from '../../../../../../src/utils/projects-sessions/trackerScheduleHold';
import type { ParsedApprovalItem } from './approvalWaits.types';
import type { ScanContext } from './chiefAlerts.types';

const liveRunWindowMs = 8 * 60 * 60_000;

/** Format any remaining launch holds so the owner does not start a second run. */
export function remainingApprovalHolds(
	ctx: ScanContext,
	item: ParsedApprovalItem,
	getRecentRuns: () => readonly Record<string, unknown>[]
): string {
	const live = findLiveRun(ctx, item.id, getRecentRuns);
	const hold = trackerScheduleHold(
		{
			schedule_off: flagText(item.state.schedule_off),
			schedule_never: flagText(item.state.schedule_never),
			schedule_hold_reason: stringOrNull(item.state.schedule_hold_reason),
			clocks: JSON.stringify(item.clocks),
			created_at: stringOrNull(item.state.created_at),
			updated_at: item.updatedAt
		},
		ctx.now
	);
	const awaiting = isTrackerAwaitingAnswer({
		needs_daniel: item.state.needs_daniel as number | boolean | null | undefined,
		resolved: item.state.resolved as number | boolean | null | undefined,
		review_status: stringOrNull(item.state.review_status)
	});
	const holds = [
		live !== undefined && `Run #${String(live)} is still live; do not launch another.`,
		hold && `It is still held: ${describeTrackerScheduleHold(hold)}.`,
		awaiting && 'It also has a question waiting for an answer.'
	].filter(Boolean);
	return holds.length ? ` ${holds.join(' ')}` : '';
}

/** Read at most the 200 most recent run updates; never full-scan the legacy runs archive. */
export function readRecentRuns(sql: SqlStorage): Record<string, unknown>[] {
	const exists = sql
		.exec("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'run_feed'")
		.toArray().length;
	if (exists === 0) return [];
	return sql
		.exec<{ payload: string }>(
			`SELECT r.payload FROM run_feed AS f INDEXED BY run_feed_time
			CROSS JOIN runs AS r ON r.id = f.id
			ORDER BY f.updated_at DESC, f.rowid ASC LIMIT 200`
		)
		.toArray()
		.map((row) => safeJsonRecord(row.payload));
}

function findLiveRun(
	ctx: ScanContext,
	itemId: string,
	getRecentRuns: () => readonly Record<string, unknown>[]
): string | number | undefined {
	const indexed = ctx.sql
		.exec<{ latest: string }>('SELECT latest FROM review_runs WHERE item = ?', itemId)
		.toArray()[0];
	if (indexed) {
		const row = ctx.sql
			.exec<{ payload: string }>('SELECT payload FROM runs WHERE id = ?', indexed.latest)
			.toArray()[0];
		const run = row ? safeJsonRecord(row.payload) : undefined;
		if (run && isLiveRun(run, ctx.node, ctx.now)) return runId(run);
	}
	const recent = getRecentRuns().find(
		(run) => run.item_id === itemId && isLiveRun(run, ctx.node, ctx.now)
	);
	return recent ? runId(recent) : undefined;
}

function isLiveRun(run: Record<string, unknown>, node: string, now: number): boolean {
	if (run.state === 'finished' || run.ended_at != null) return false;
	const seenAt = Number(run.resumed_at ?? run.started_at ?? run.queued_at ?? 0);
	return run.node === node || now - seenAt <= liveRunWindowMs;
}

function runId(run: Record<string, unknown>): string | number | undefined {
	return typeof run.id === 'number' || typeof run.id === 'string' ? run.id : undefined;
}

function flagText(value: unknown): string | null {
	return value == null ? null : String(value);
}

export function stringOrNull(value: unknown): string | null {
	return typeof value === 'string' && value.trim() ? value.trim() : null;
}

export function safeJsonRecord(text: string): Record<string, unknown> {
	try {
		const parsed = JSON.parse(text) as unknown;
		return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
			? (parsed as Record<string, unknown>)
			: {};
	} catch {
		return {};
	}
}
