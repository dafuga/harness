// @harness-uid u_bl6xl2h4a3
import type { TrackerModelEvidence } from '../../../utils/agents-providers/trackerEscalation.types';
import type {
	TrackerCrashEvidence,
	TrackerEvidenceNotes,
	TrackerEvidenceRun
} from './trackerItemModelEvidence.types';
import { isContextCheckpoint } from './trackerWatchdogContext';

const lostSession = /session (?:disappeared|(?:was )?lost)/i;
const failures = new Set(['failed', 'rejected', 'timed_out']);
// How Chief of Staff records a model-quality incident: a note naming the model that struggled.
const incidentNote = /^model[ -](?:quality[ -])?incident:\s*([a-z0-9][a-z0-9._:-]*[a-z0-9])/i;

/** The failed attempts and model-quality incidents recorded on one item. */
export function trackerItemModelEvidence(
	runs: readonly TrackerEvidenceRun[],
	notes: TrackerEvidenceNotes
): TrackerModelEvidence {
	return {
		failed: runs.filter((run) => attemptFailed(run, notes)).map((run) => modelFailure(run, notes)),
		incidents: notes.flatMap(({ text }) => incidentNote.exec(text)?.[1] ?? [])
	};
}

/**
 * The item's evidence including the attempt now being retried, which may not be saved yet.
 * A saved lost session keeps being judged as lost.
 */
export function trackerRetryEvidence(
	saved: readonly TrackerEvidenceRun[],
	notes: TrackerEvidenceNotes,
	failing?: Pick<TrackerEvidenceRun, 'node' | 'id' | 'model' | 'effort'> &
		Partial<Pick<TrackerEvidenceRun, 'failure_reason' | 'outcome'>>
): TrackerModelEvidence {
	const same = (run: TrackerEvidenceRun) => failing?.id === run.id && failing.node === run.node;
	const evidence = trackerItemModelEvidence(
		saved.filter((run) => !same(run)),
		notes
	);
	if (!failing) return evidence;
	const retried = modelFailure({ ...saved.find(same), ...failing }, notes);
	return { ...evidence, failed: [...evidence.failed, retried] };
}

function modelFailure(
	run: Pick<TrackerEvidenceRun, 'model' | 'effort'> & Partial<TrackerEvidenceRun>,
	notes: TrackerEvidenceNotes
) {
	const { model, effort = null, failure_reason: reason, outcome } = run;
	const lost = lostWithoutHandoff(run as TrackerEvidenceRun, notes);
	return {
		model,
		effort,
		...(reason && { reason }),
		...(outcome && { outcome }),
		...(lost && { lost })
	};
}

function attemptFailed(run: TrackerEvidenceRun, notes: TrackerEvidenceNotes) {
	if (run.redone_by != null) return true;
	if (run.state !== 'finished') return false;
	return (
		failures.has(run.outcome ?? '') ||
		(run.model === 'muse-ember-1.1' &&
			(run.outcome === 'blocked' ||
				(run.started_at == null &&
					/startup|start failed|failed to start/i.test(run.failure_reason ?? '')))) ||
		lostWithoutHandoff(run, notes)
	);
}

/** A started session that vanished without a context checkpoint is a failed attempt. */
export function lostWithoutHandoff(run: TrackerCrashEvidence, notes: TrackerEvidenceNotes) {
	return (
		run.started_at != null &&
		run.outcome === 'abandoned' &&
		lostSession.test(run.failure_reason ?? '') &&
		!hasContextCheckpoint(run, notes)
	);
}

// A launch error appends its own line after this, and resuming would only repeat it.
const killedSession = /^session exited without tracker done(?: \(exit \d+\))?$/;

/** A started session that died with no done, blocked or stopped report. */
export function crashedRun(run: TrackerCrashEvidence, notes: TrackerEvidenceNotes): boolean {
	if (run.started_at == null) return false;
	const killed = run.outcome === 'failed' && killedSession.test(run.failure_reason ?? '');
	return (killed || lostWithoutHandoff(run, notes)) && !stoppedWithNote(run, notes);
}

function stoppedWithNote(run: TrackerCrashEvidence, notes: TrackerEvidenceNotes) {
	return notesWhile(run, notes).some(({ text }) => /^stopped:/i.test(text));
}

export function hasContextCheckpoint(
	run: TrackerCrashEvidence,
	notes: TrackerEvidenceNotes
): boolean {
	return notesWhile(run, notes).some(({ text }) => isContextCheckpoint(text));
}

/** The notes this computer recorded while the attempt was alive. */
function notesWhile(run: TrackerCrashEvidence, notes: TrackerEvidenceNotes) {
	const start = Math.max(run.started_at ?? 0, run.queued_at ?? 0);
	return notes.filter(
		({ node, at }) =>
			node === run.node && Date.parse(at) >= start && Date.parse(at) <= (run.ended_at ?? Infinity)
	);
}
