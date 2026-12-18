import type { TrackerHubOperation } from '../../../models/projects-sessions/TrackerHub.types';
import type { TimerJobFence } from './timerFence.types';
import type { IgnoreExpiryJobDeps } from './timerInternals.types';
import type { TimerItem, TimerJobOutcome, TimerStorePort } from './timers.types';
import { defaultTrackerTimeZone, formatHubHlc, wallClockToEpochMs } from './timerTime';

/** Restore timed-ignored items once expired while leaving permanent ignores untouched. */
export function runIgnoreExpiryJob(deps: IgnoreExpiryJobDeps): TimerJobOutcome {
	const { store, fence, now, timeZone = defaultTrackerTimeZone } = deps;
	const generation = fence.workerGeneration('ignore-expiry', now);
	if (generation === undefined) {
		return { job: 'ignore-expiry', ran: false, effects: 0, nextAt: null };
	}
	const ops: TrackerHubOperation[] = [];
	let nextAt: number | null = null;
	let counter = 0;
	for (const item of store.listItems()) {
		const expiry = timedIgnoreExpiry(item, timeZone);
		if (expiry === undefined) continue;
		if (expiry.at > now) {
			nextAt = minTime(nextAt, expiry.at);
			continue;
		}
		const op = buildUnignoreOp({
			item,
			expiryRaw: expiry.raw,
			store,
			fence,
			generation,
			now,
			counter
		});
		if (op) {
			counter++;
			ops.push(op);
		}
	}
	if (ops.length) store.applyOps(ops);
	return { job: 'ignore-expiry', ran: true, effects: ops.length, nextAt };
}

function buildUnignoreOp(input: {
	item: TimerItem;
	expiryRaw: string;
	store: TimerStorePort;
	fence: TimerJobFence;
	generation: number;
	now: number;
	counter: number;
}): TrackerHubOperation | undefined {
	const { item, expiryRaw, store, fence, generation, now, counter } = input;
	const effectKey = `ignore-expiry|${item.id}|${item.clocks.ignored_until || expiryRaw}`;
	if (fence.hasRecordedEffect('ignore-expiry', effectKey)) return undefined;
	const restored = restoredStatus(item);
	if (!fence.recordWorkerEffect('ignore-expiry', generation, effectKey, restored)) return undefined;
	const hlc = formatHubHlc(now, counter, store.node);
	return {
		op_id: hlc,
		item_id: item.id,
		fields: {
			status: restored,
			ignored_until: null,
			ignored_from: null,
			'note+': `ignore expired; back to ${restored}`
		},
		hlc,
		node: store.node,
		actor: 'timer:ignore-expiry'
	};
}

function minTime(current: number | null, candidate: number): number {
	return current === null ? candidate : Math.min(current, candidate);
}

function timedIgnoreExpiry(
	item: TimerItem,
	timeZone: string
): { raw: string; at: number } | undefined {
	if (item.state.status !== 'ignored') return undefined;
	const raw = item.state.ignored_until;
	if (typeof raw !== 'string' || !raw.trim()) return undefined;
	const trimmed = raw.trim();
	const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
	if (dateMatch) {
		const [, year, month, day] = dateMatch.map(Number);
		const at = wallClockToEpochMs({ year, month, day, hour: 0, minute: 0 }, timeZone);
		return { raw: trimmed, at };
	}
	const at = Date.parse(trimmed);
	return Number.isFinite(at) ? { raw: trimmed, at } : undefined;
}

function restoredStatus(item: TimerItem): string {
	const prior = item.state.ignored_from;
	return typeof prior === 'string' && prior.trim() && prior !== 'ignored' ? prior.trim() : 'open';
}
