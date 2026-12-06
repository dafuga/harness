// @harness-uid u_bl6xl2h4a3
import { attemptKey } from '../../agents-providers/tracker-dispatcher-service/launchEligibility';
import { recoveryGrace } from '../watchdog-recovery-service/watchdogRecoverySessions';
import { hostWait } from './trackerRecoveryHistory';
import { crashedRun } from './trackerItemModelEvidence';
import { dispatchRunRows } from '../../../repositories/projects-sessions/tracker-dispatch-repository/dispatchRunRows';
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import type { TrackerRunReceipt } from '../../agents-providers/TrackerDispatcherService.types';
import type { TrackerEvidenceNotes } from './trackerItemModelEvidence.types';

/** The same choice, read from the Tracker database for a run about to start here. */
export function trackerHostResume(
	store: TrackerPersistenceService,
	item: Pick<TrackerItem, 'id' | 'notes_log'>,
	run: TrackerRunReceipt
) {
	const runs = dispatchRunRows(store.database, run.node, item.id);
	return trackerCrashResume(runs, run, item.notes_log);
}

/** The crashed attempt the next run on this computer should resume, if resuming can still work. */
export function trackerCrashResume(
	runs: readonly TrackerRunReceipt[],
	next: Pick<TrackerRunReceipt, 'node' | 'id' | 'cli' | 'launch_source' | 'attempt'>,
	notes: TrackerEvidenceNotes
): { key: string } | undefined {
	// An operator's own launch always starts fresh. The dispatcher's retries of it are automatic.
	if (next.launch_source === 'manual' && next.attempt <= 1) return undefined;
	const earlier = runs
		.filter(({ node, id }) => node === next.node && id < next.id)
		.sort((left, right) => left.id - right.id);
	const started = earlier.filter(({ started_at }) => started_at != null);
	const prior = started.at(-1);
	if (prior?.cli !== next.cli || !crashedRun(prior, notes)) return undefined;
	if (earlier.some((run) => run.id > prior.id && refusedStart(run))) return undefined;
	if (resumeKeepsDying(prior, started.at(-2), notes)) return undefined;
	return { key: attemptKey(prior) };
}

function refusedStart(run: TrackerRunReceipt) {
	return (
		(run.outcome === 'failed' || run.outcome === 'rejected') && !hostWait(run.failure_reason ?? '')
	);
}

function resumeKeepsDying(
	prior: TrackerRunReceipt,
	before: TrackerRunReceipt | undefined,
	notes: TrackerEvidenceNotes
) {
	const lived = (prior.ended_at ?? 0) - (prior.started_at ?? 0);
	return lived < recoveryGrace && before !== undefined && crashedRun(before, notes);
}
