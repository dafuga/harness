// @harness-uid u_bl6xl2h4a3
import { trackerClockMilliseconds } from '../../../utils/projects-sessions/nextTrackerClock';
import { sanitizeTrackerText } from '../../../utils/projects-sessions/sanitizeTrackerText';
import {
	describeTrackerScheduleHold,
	trackerScheduleHold
} from '../../../utils/projects-sessions/trackerScheduleHold';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { hasLiveHandTmuxSession, liveTmuxOwnerSession } from './trackerExpectedWait';
import { manualLivenessFromNotes, watchdogNote } from './trackerManualLiveness';
import type {
	MissedRecheckEvidence,
	StoredItemRow,
	StoredNote,
	StoredRun
} from './trackerOverdueRecheckEscalation.types';
import { isContextCheckpoint } from './trackerWatchdogContext';

const activeRunStates = new Set(['running', 'observed', 'verifying']);
const closed = new Set(['done', 'ignored']);

/**
 * Fresh evidence for one missed recheck: the newest run-bound checkpoint, current liveness
 * (managed run, hand-started tmux, manual signal), last non-watchdog activity, and any
 * schedule hold. Eligible only while the item is open and some live or held-work signal
 * remains; a stopped manual session with nothing else live is not escalated.
 */
export function missedRecheckEvidence(
	store: TrackerPersistenceService,
	itemId: string,
	now: number
): MissedRecheckEvidence | undefined {
	const row = storedItem(store, itemId);
	if (!row) return undefined;
	const notes = storedNotes(store, itemId);
	const signals = liveSignals({ store, row, itemId, notes, now });
	if (!eligibleFor(row, signals)) return undefined;
	return {
		checkpoint: notes.find(({ text }) => isContextCheckpoint(text)),
		lastActivity: notes.find(({ text }) => !watchdogNote.test(text)),
		liveness: livenessText({ ...signals, itemId, status: row.status }),
		holdText: signals.hold ? describeTrackerScheduleHold(signals.hold) : 'none recorded'
	};
}

function storedItem(store: TrackerPersistenceService, itemId: string): StoredItemRow | undefined {
	const row = store.database
		.prepare(
			`SELECT status, deleted, blocked_reason, schedule_off, schedule_never,
				schedule_hold_reason, clocks, created_at, updated_at
			FROM items WHERE id = ?`
		)
		.get(itemId) as StoredItemRow | undefined;
	return row && !row.deleted && !closed.has(row.status) ? row : undefined;
}

function liveSignals(input: {
	store: TrackerPersistenceService;
	row: StoredItemRow;
	itemId: string;
	notes: readonly StoredNote[];
	now: number;
}) {
	const { store, row, itemId, notes, now } = input;
	return {
		manual: manualLivenessFromNotes([...notes].reverse(), now),
		run: latestRun(store, itemId),
		handOwner: liveTmuxOwnerSession(row.blocked_reason),
		liveHand: hasLiveHandTmuxSession(
			store,
			{ id: itemId, status: row.status, blocked_reason: row.blocked_reason },
			now
		),
		hold: trackerScheduleHold(row, now)
	};
}

function eligibleFor(row: StoredItemRow, signals: ReturnType<typeof liveSignals>): boolean {
	const { manual, run, handOwner, liveHand, hold } = signals;
	if (row.status === 'in_progress') return true;
	if (handOwner !== undefined || liveHand) return true;
	if (run && activeRunStates.has(run.state)) return true;
	if (manual.state === 'live' || manual.state === 'unknown') return true;
	return hold?.reason === 'Never auto-launch' && manual.state !== 'stopped';
}

function storedNotes(store: TrackerPersistenceService, itemId: string): StoredNote[] {
	const rows = store.database
		.prepare('SELECT hlc, text FROM item_notes WHERE item_id = ? ORDER BY hlc DESC LIMIT 40')
		.all(itemId) as { hlc: string; text: string }[];
	return rows
		.map(({ hlc, text }) => ({ at: trackerClockMilliseconds(hlc), text }))
		.filter(({ at }) => at > 0);
}

function latestRun(store: TrackerPersistenceService, itemId: string): StoredRun | undefined {
	const { database } = store;
	const found: StoredRun[] = [];
	for (const table of ['runs', 'remote_runs']) {
		if (
			!database.prepare("SELECT 1 FROM sqlite_schema WHERE name = ? AND type = 'table'").get(table)
		)
			continue;
		const row = database
			.prepare(
				`SELECT id, state, started_at, resumed_at FROM ${table} WHERE item_id = ?
				ORDER BY COALESCE(resumed_at, started_at, queued_at) DESC LIMIT 1`
			)
			.get(itemId) as StoredRun | undefined;
		if (row) found.push(row);
	}
	return found.sort(
		(a, b) => (b.resumed_at ?? b.started_at ?? 0) - (a.resumed_at ?? a.started_at ?? 0)
	)[0];
}

function livenessText({
	run,
	handOwner,
	liveHand,
	manual,
	itemId,
	status
}: {
	run?: StoredRun;
	handOwner?: string;
	liveHand: boolean;
	manual: ReturnType<typeof manualLivenessFromNotes>;
	itemId: string;
	status: string;
}): string[] {
	const parts: string[] = [];
	if (run)
		parts.push(
			`run #${run.id} ${run.state}` +
				(run.started_at ? ` started ${new Date(run.started_at).toISOString()}` : '')
		);
	if (handOwner) parts.push(`hand-started tmux ${handOwner}`);
	else if (liveHand) parts.push(`live hand session cos-${itemId.slice(0, 6)}`);
	if (manual.state === 'live')
		parts.push(`manual session live (last signal ${new Date(manual.signalAt).toISOString()})`);
	else if (manual.state === 'unknown')
		parts.push(`manual liveness unknown (last signal ${new Date(manual.signalAt).toISOString()})`);
	else if (manual.state === 'stopped')
		parts.push(`manual session stopped ${new Date(manual.stoppedAt).toISOString()}`);
	if (!parts.length) parts.push(status === 'in_progress' ? 'item in progress' : 'held work');
	return parts;
}

/** One-line excerpt of a stored note for alert evidence. */
export function evidenceExcerpt(text: string): string {
	return sanitizeTrackerText(text).replace(/\s+/g, ' ').trim().slice(0, 140);
}
