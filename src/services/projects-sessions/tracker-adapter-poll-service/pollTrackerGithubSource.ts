// @harness-uid u_wlip653voz
import type { TrackerAdapterSourceRepository } from '../../../repositories/projects-sessions/TrackerAdapterSourceRepository';
import type { TrackerAdapterSource } from '../../../repositories/projects-sessions/TrackerAdapterRepository.types';
import type {
	TrackerAdapterIntakeContext,
	TrackerAdapterPollOptions,
	TrackerAdapterPollResult,
	TrackerAdapterReadQuery
} from '../TrackerAdapterPollService.types';
import { assertTrackerPollActive, trackerAdapterPollFailure } from './trackerAdapterPollError';
import { completeTrackerGithubPoll } from './reconcileTrackedGithubIssues';
import { readTrackerComments, readTrackerIssues } from './readTrackerIntake';

const overlapMs = 5_000;
const commentBackfillMs = 7 * 86_400_000;

export async function pollTrackerGithubSource(
	context: TrackerAdapterIntakeContext,
	sources: TrackerAdapterSourceRepository,
	source: TrackerAdapterSource,
	options: TrackerAdapterPollOptions & { signal: AbortSignal }
): Promise<TrackerAdapterPollResult> {
	const now = context.dependencies.now ?? Date.now;
	const startedAt = now();
	const { signal } = options;
	const dryRun = Boolean(options.dryRun);
	const commentsOnly = Boolean(options.backfillComments);
	const query = pollWindow(source, options, startedAt);
	try {
		const result = await pollIntake(context, source, query, { dryRun, commentsOnly });
		if (dryRun || commentsOnly) return { ...result, synced_back: 0, sync_errors: [] };
		sources.advance(source.id, startedAt);
		const sync = await completeTrackerGithubPoll(context, source, signal);
		sources.recordRun(source.id, now(), sync.sync_errors[0]?.error ?? null);
		return { ...result, ...sync };
	} catch (error) {
		assertTrackerPollActive(signal);
		const failure = trackerAdapterPollFailure(error instanceof Error ? error : undefined);
		if (!dryRun && !commentsOnly) sources.recordRun(source.id, now(), failure.message);
		throw failure;
	}
}

/** A comment backfill rereads a fixed window; other polls resume just before the cursor. */
function pollWindow(
	source: TrackerAdapterSource,
	options: TrackerAdapterPollOptions & { signal: AbortSignal },
	startedAt: number
) {
	return {
		since: options.backfillComments ? startedAt - commentBackfillMs : source.cursor - overlapMs,
		backfill: Boolean(options.backfill),
		signal: options.signal
	};
}

async function pollIntake(
	context: TrackerAdapterIntakeContext,
	source: TrackerAdapterSource,
	query: TrackerAdapterReadQuery,
	options: { dryRun: boolean; commentsOnly: boolean }
) {
	if (options.commentsOnly && query.backfill)
		throw new TypeError('Only one backfill mode is allowed');
	const issues = options.commentsOnly
		? { actions: [], events: 0 }
		: await readTrackerIssues(context, source, query, options.dryRun);
	const comments = await readTrackerComments(context, source, query, options);
	assertTrackerPollActive(query.signal);
	return {
		status: 'polled' as const,
		id: source.id,
		dry_run: options.dryRun,
		actions: [...issues.actions, ...comments.actions],
		events: issues.events + comments.events
	};
}
