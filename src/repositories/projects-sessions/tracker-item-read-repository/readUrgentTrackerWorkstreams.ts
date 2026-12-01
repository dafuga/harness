// @harness-uid u_xba7ieg4je
import type { SqliteDatabase } from '../../../core/development-tooling/sqliteTypes';
import { readTrackerWorkstream } from '../../../utils/projects-sessions/trackerWorkstream';
import type {
	TrackerUrgentWorkstream,
	TrackerWorkstreamEvidence,
	TrackerWorkstreamStep
} from '../../../utils/projects-sessions/trackerWorkstream.types';
import { readWorkstreamStepHistory, workstreamCreatedAt } from './trackerWorkstreamHistory';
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
			return { ...step, row, ...readWorkstreamStepHistory(row, history, now) };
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

function stalledWorkstream(
	parent: WorkstreamRow,
	review_at: string,
	steps: WorkstreamStepState[],
	sources: ReturnType<typeof workstreamSources>
): TrackerUrgentWorkstream | undefined {
	const { now } = sources;
	const required = steps.filter(({ optional }) => !optional);
	const next = required.find(({ row }) => row?.status !== 'done');
	const holds = openHolds(steps, now);
	const overdue = holds.find(({ overdue }) => overdue);
	if (!next && !overdue) return undefined;
	const completed = required.slice(0, next ? required.indexOf(next) : required.length);
	const evidence = latestEvidence(parent, next, latestCompletion(completed), sources);
	const stalled = next && !holds.some(({ id }) => id === next.id) && now - evidence.at >= twoHours;
	const action = stalled ? next : steps.find(({ id }) => id === overdue?.id);
	if (!action) return undefined;
	return {
		id: parent.id,
		title: parent.title,
		owner: parent.owner ?? 'Unassigned',
		review_at,
		stalled_since: stalled ? evidence.at + twoHours : Date.parse(overdue!.review_at),
		blocker: oldestBlocker(next, action),
		evidence,
		holds,
		next: nextStep(parent, action)
	};
}

function latestCompletion(steps: WorkstreamStepState[]) {
	return steps
		.map(({ completed }) => completed)
		.filter((entry) => entry !== undefined)
		.sort((a, b) => b.at - a.at)[0];
}

function oldestBlocker(next: WorkstreamStepState | undefined, selected: WorkstreamStepState) {
	return (
		[next?.blocker, selected.blocker]
			.filter((entry) => entry !== undefined)
			.sort((a, b) => a.at - b.at)[0] ?? null
	);
}

function nextStep(parent: WorkstreamRow, step: WorkstreamStepState) {
	return {
		id: step.id,
		owner: step.row?.owner ?? parent.owner ?? 'Unassigned',
		action: step.action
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

function latestEvidence(
	parent: WorkstreamRow,
	next: WorkstreamStepState | undefined,
	completion: TrackerWorkstreamEvidence | undefined,
	sources: ReturnType<typeof workstreamSources>
): TrackerWorkstreamEvidence {
	const registered = {
		id: parent.id,
		at: workstreamCreatedAt(parent, sources.now),
		text: 'Workstream registered'
	};
	if (!next) return completion ?? registered;
	const eligibleSince = completion?.at ?? 0;
	const anchor = workstreamCreatedAt(next.row ?? parent, sources.now);
	const since = Math.max(eligibleSince, anchor);
	const latest = [...next.evidence, ...sources.liveEvidence(next, eligibleSince)]
		.filter(({ at }) => at >= since)
		.sort((a, b) => b.at - a.at)[0];
	if (latest) return latest;
	if (completion?.at === since) return completion;
	return {
		id: next.id,
		at: since,
		text: next.row ? 'Dependency became eligible' : 'Check the dependency ID'
	};
}

function closed(status: string) {
	return status === 'done' || status === 'ignored';
}
