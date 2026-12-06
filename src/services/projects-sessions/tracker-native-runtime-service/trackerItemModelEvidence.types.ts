// @harness-uid u_bl6xl2h4a3
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import type { TrackerListedRun } from '../../../repositories/projects-sessions/TrackerRunReadRepository.types';

/** What judging an attempt needs from a local or replicated run. */
export type TrackerEvidenceRun = Pick<
	TrackerListedRun,
	| 'node'
	| 'id'
	| 'model'
	| 'effort'
	| 'state'
	| 'outcome'
	| 'failure_reason'
	| 'redone_by'
	| 'queued_at'
	| 'started_at'
	| 'ended_at'
>;

/** What telling a crash from a reported ending needs. */
export type TrackerCrashEvidence = Pick<
	TrackerListedRun,
	'node' | 'id' | 'outcome' | 'failure_reason' | 'queued_at' | 'started_at' | 'ended_at'
>;

export type TrackerEvidenceNotes = TrackerItem['notes_log'];
