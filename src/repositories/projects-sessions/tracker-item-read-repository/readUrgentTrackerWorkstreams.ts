// @harness-uid u_xba7ieg4je
import type { SqliteDatabase } from '../../../core/development-tooling/sqliteTypes';
import { trackerClockMilliseconds } from '../../../utils/projects-sessions/nextTrackerClock';
import { readTrackerWorkstream } from '../../../utils/projects-sessions/trackerWorkstream';
import type {
	TrackerUrgentWorkstream,
	TrackerWorkstreamEvidence,
	TrackerWorkstreamStep
} from '../../../utils/projects-sessions/trackerWorkstream.types';
import { TrackerRunReadRepository } from '../TrackerRunReadRepository';
import type {
	WorkstreamJournalRow,
	WorkstreamRow,
	WorkstreamStepState
} from './readUrgentTrackerWorkstreams.types';

const twoHours = 120 * 60_000;

export function readUrgentTrackerWorkstreams(
	database: SqliteDatabase,
	now: number
): TrackerUrgentWorkstream[] | undefined {
	const parents = database
		.prepare('SELECT * FROM items WHERE workstream IS NOT NULL AND deleted = 0')
		.all() as WorkstreamRow[];
	if (!parents.length) return undefined;
	const sources = workstreamSources(database, now);
	return parents
		.flatMap((parent) => {
			if (parent.priority !== 'urgent' || closed(parent.status)) return [];
			const settings = readTrackerWorkstream(parent.workstream);
			if (!settings) return [];
			const steps = settings.dependencies.map((step) => sources.step(step, parent.id));
			const report = stalledWorkstream(parent, settings.review_at, steps, sources);
			return report ? [report] : [];
		})
		.sort((a, b) => a.stalled_since - b.stalled_since || a.id.localeCompare(b.id));
}

function workstreamSources(database: SqliteDatabase, now: number) {
	const item = database.prepare('SELECT * FROM items WHERE id = ? AND deleted = 0');
	const journal = database.prepare(`
		SELECT hlc, json_extract(fields, '$.status') AS status,
			json_extract(fields, '$.blocked_reason') AS blocked_reason,
			json_extract(fields, '$.workstream_evidence') AS workstream_evidence,
			json_extract(fields, '$."note+"') AS note
		FROM ops WHERE item_id = ? AND (json_type(fields, '$.status') IS NOT NULL
			OR json_type(fields, '$.workstream_evidence') IS NOT NULL) ORDER BY hlc
	`);
	const runs = new TrackerRunReadRepository(database, '');
	return {
		now,
		step(step: TrackerWorkstreamStep, parentId: string): WorkstreamStepState {
			const row =
				step.id === parentId ? undefined : (item.get(step.id) as WorkstreamRow | undefined);
			const history = row ? (journal.all(step.id) as WorkstreamJournalRow[]) : [];
			return { ...step, row, ...stepJournal(row, history, now) };
		},
		liveEvidence(step: WorkstreamStepState, eligibleSince: number) {
			return runs.list({ itemId: step.id }).flatMap((run) => {
				const { activity_at, observed_at, started_at, state, id } = run;
				if (!activity_at || !observed_at || !started_at || state === 'queued') return [];
				if (
					activity_at < Math.max(started_at, eligibleSince) ||
					activity_at > observed_at ||
					observed_at > now
				)
					return [];
				return [{ id: step.id, at: activity_at, text: `Observed activity on run #${id}` }];
			});
		}
	};
}

function stepJournal(row: WorkstreamRow | undefined, history: WorkstreamJournalRow[], now: number) {
	const evidence: TrackerWorkstreamEvidence[] = [];
	if (!row) return { evidence };
	let status: string | null = null;
	let blockedAt = 0;
	let completed: TrackerWorkstreamEvidence | undefined;
	const seen = new Set<string>();
	for (const event of history) {
		const at = trackerClockMilliseconds(event.hlc);
		if (at > now) continue;
		if (event.status && status !== event.status) {
			status = event.status;
			if (status === 'blocked' && !blockedAt) {
				blockedAt = at;
				evidence.push({ id: row.id, at, text: event.blocked_reason ?? 'Marked blocked' });
			}
			if (status === 'done') {
				blockedAt = 0;
				completed = { id: row.id, at, text: event.note ?? 'Completed dependency' };
			}
		}
		const text = event.workstream_evidence?.trim();
		if (text && !seen.has(text)) {
			blockedAt = 0;
			evidence.push({ id: row.id, at, text });
			seen.add(text);
		}
	}
	const blocker =
		row.status === 'blocked'
			? {
					id: row.id,
					at: blockedAt || createdAt(row, now),
					reason: row.blocked_reason ?? 'Marked blocked'
				}
			: undefined;
	return { evidence, blocker, completed: row.status === 'done' ? completed : undefined };
}

function stalledWorkstream(
	parent: WorkstreamRow,
	review_at: string,
	steps: WorkstreamStepState[],
	sources: ReturnType<typeof workstreamSources>
): TrackerUrgentWorkstream | undefined {
	const { now } = sources;
	const required = steps.filter(({ optional }) => !optional);
	const index = required.findIndex(({ row }) => row?.status !== 'done');
	const next = required[index];
	const holds = openHolds(steps, now);
	const overdue = holds.find(({ overdue }) => overdue);
	if (!next && !overdue) return undefined;
	const completion = required
		.slice(0, index < 0 ? required.length : index)
		.map(({ completed }) => completed)
		.filter((entry) => entry !== undefined)
		.sort((a, b) => b.at - a.at)[0];
	const evidence = latestEvidence({ parent, next, completion, sources });
	const held = next && holds.some(({ id }) => id === next.id);
	const stalled = next && !held && now - evidence.at >= twoHours;
	const action = stalled ? next : overdue && steps.find(({ id }) => id === overdue.id);
	if (!action) return undefined;
	const blocker =
		[next?.blocker, action.blocker]
			.filter((entry) => entry !== undefined)
			.sort((a, b) => a.at - b.at)[0] ?? null;
	return {
		id: parent.id,
		title: parent.title,
		owner: parent.owner ?? 'Unassigned',
		review_at,
		stalled_since: stalled ? evidence.at + twoHours : Date.parse(overdue!.review_at),
		blocker,
		evidence,
		holds,
		next: {
			id: action.id,
			owner: action.row?.owner ?? parent.owner ?? 'Unassigned',
			action: action.action
		}
	};
}

function openHolds(steps: WorkstreamStepState[], now: number) {
	return steps
		.flatMap(({ id, defer, row }) =>
			defer && row?.status !== 'done'
				? [{ id, ...defer, overdue: Date.parse(defer.review_at) <= now }]
				: []
		)
		.sort((a, b) => a.review_at.localeCompare(b.review_at));
}

function latestEvidence({
	parent,
	next,
	completion,
	sources
}: {
	parent: WorkstreamRow;
	next: WorkstreamStepState | undefined;
	completion: TrackerWorkstreamEvidence | undefined;
	sources: ReturnType<typeof workstreamSources>;
}): TrackerWorkstreamEvidence {
	const eligibleSince = completion?.at ?? 0;
	const fallback = {
		id: next?.id ?? parent.id,
		at: Math.max(eligibleSince, createdAt(next?.row ?? parent, sources.now)),
		text: next?.row
			? 'Dependency became eligible'
			: 'Workstream registered; check the dependency ID'
	};
	const evidence = next ? [...next.evidence, ...sources.liveEvidence(next, eligibleSince)] : [];
	const latest = evidence.filter(({ at }) => at >= fallback.at).sort((a, b) => b.at - a.at)[0];
	return latest ?? (completion?.at === fallback.at ? completion : fallback);
}

function createdAt(row: WorkstreamRow, now: number) {
	const at = Date.parse(row.created_at);
	return Number.isFinite(at) ? Math.min(now, at) : now;
}

function closed(status: string) {
	return status === 'done' || status === 'ignored';
}
