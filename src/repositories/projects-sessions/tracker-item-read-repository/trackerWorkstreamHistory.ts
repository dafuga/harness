// @harness-uid u_xba7ieg4je
import { trackerClockMilliseconds } from '../../../utils/projects-sessions/nextTrackerClock';
import type {
	WorkstreamHistory,
	WorkstreamJournalRow,
	WorkstreamRow
} from './readUrgentTrackerWorkstreams.types';

export function readWorkstreamStepHistory(
	row: WorkstreamRow | undefined,
	events: WorkstreamJournalRow[],
	now: number
) {
	if (!row) return { evidence: [] };
	const history: WorkstreamHistory = { status: null, evidence: [], seen: new Set() };
	for (const event of events) {
		const at = trackerClockMilliseconds(event.hlc);
		if (at > now) continue;
		recordStatus(history, event, row.id, at);
		const text = event.workstream_evidence?.trim();
		if (!text || history.seen.has(text)) continue;
		delete history.blockedAt;
		history.evidence.push({ id: row.id, at, text });
		history.seen.add(text);
	}
	return {
		evidence: history.evidence,
		completed: row.status === 'done' ? history.completed : undefined,
		blocker: row.status === 'blocked' ? currentBlocker(row, history.blockedAt, now) : undefined
	};
}

function recordStatus(
	history: WorkstreamHistory,
	event: WorkstreamJournalRow,
	id: string,
	at: number
) {
	if (!event.status || history.status === event.status) return;
	history.status = event.status;
	if (event.status === 'done') {
		delete history.blockedAt;
		history.completed = { id, at, text: event.note ?? 'Completed dependency' };
	}
	if (event.status === 'blocked' && history.blockedAt === undefined) {
		history.blockedAt = at;
		history.evidence.push({ id, at, text: event.blocked_reason ?? 'Marked blocked' });
	}
}

function currentBlocker(row: WorkstreamRow, at: number | undefined, now: number) {
	return {
		id: row.id,
		at: at ?? workstreamCreatedAt(row, now),
		reason: row.blocked_reason ?? 'Marked blocked'
	};
}

export function workstreamCreatedAt(row: WorkstreamRow, now: number) {
	const at = Date.parse(row.created_at);
	return Number.isFinite(at) ? Math.min(now, at) : now;
}
