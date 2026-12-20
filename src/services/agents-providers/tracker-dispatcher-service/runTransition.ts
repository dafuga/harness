// @harness-uid u_rzpjc6wqqy
import type {
	TrackerDispatchDecision,
	TrackerDispatchEvent,
	TrackerDispatchPolicy,
	TrackerDispatchSnapshot,
	TrackerRunReceipt,
	TrackerSessionEvidence
} from '../TrackerDispatcherService.types';
import { skip } from './launchEligibility';
import { retireUnstartedRun } from './runClaim';
import { recordStartupProgress } from './runStartupProgress';
import { monitorRun } from './runMonitor';
import { recordVerification, rejectRun } from './runReview';
import { matchesSession, recordFinalReport, reopenAnswered, resumeRun } from './runResume';
import { etaFor, failRun, recordRun, reviseRun } from './runReceipt';

type RunClock = { policy: TrackerDispatchPolicy; now: number };
type RunHandler = (
	snapshot: TrackerDispatchSnapshot,
	run: TrackerRunReceipt,
	event: TrackerDispatchEvent,
	clock: RunClock
) => TrackerDispatchDecision;

const runHandlers = {
	session: (
		snapshot: TrackerDispatchSnapshot,
		run: TrackerRunReceipt,
		event: Extract<TrackerDispatchEvent, { type: 'session' }>,
		clock: RunClock
	) => adoptSession(run, event.session, clock, snapshot),
	monitor: (
		snapshot: TrackerDispatchSnapshot,
		run: TrackerRunReceipt,
		event: Extract<TrackerDispatchEvent, { type: 'monitor' }>,
		clock: RunClock
	) => monitorRun(snapshot, run, event, clock),
	'startup-failed': (
		snapshot: TrackerDispatchSnapshot,
		run: TrackerRunReceipt,
		event: Extract<TrackerDispatchEvent, { type: 'startup-failed' }>,
		clock: RunClock
	) => recordStartupFailure(snapshot, run, event, clock),
	'never-started': (
		snapshot: TrackerDispatchSnapshot,
		run: TrackerRunReceipt,
		_event: Extract<TrackerDispatchEvent, { type: 'never-started' }>,
		clock: RunClock
	) => retireUnstartedRun(snapshot, run, clock),
	verified: (
		snapshot: TrackerDispatchSnapshot,
		run: TrackerRunReceipt,
		event: Extract<TrackerDispatchEvent, { type: 'verified' }>,
		clock: RunClock
	) => recordVerification(snapshot, run, event, clock),
	resume: (
		snapshot: TrackerDispatchSnapshot,
		run: TrackerRunReceipt,
		event: Extract<TrackerDispatchEvent, { type: 'resume' }>,
		clock: RunClock
	) => resumeRun(snapshot, run, event.session, clock),
	'answered-without-session': (
		snapshot: TrackerDispatchSnapshot,
		run: TrackerRunReceipt,
		_event: Extract<TrackerDispatchEvent, { type: 'answered-without-session' }>,
		clock: RunClock
	) => reopenAnswered(snapshot, run, clock),
	'final-report': (
		snapshot: TrackerDispatchSnapshot,
		run: TrackerRunReceipt,
		event: Extract<TrackerDispatchEvent, { type: 'final-report' }>,
		clock: RunClock
	) => recordFinalReport(snapshot, run, event, clock.now),
	reject: (
		snapshot: TrackerDispatchSnapshot,
		run: TrackerRunReceipt,
		event: Extract<TrackerDispatchEvent, { type: 'reject' }>,
		clock: RunClock
	) => rejectRun(snapshot, run, event.reason, clock)
};

export function transitionRun(
	snapshot: TrackerDispatchSnapshot,
	run: TrackerRunReceipt,
	event: TrackerDispatchEvent,
	clock: RunClock
): TrackerDispatchDecision {
	if (event.type === 'startup-progress') return recordStartupProgress(snapshot, run, clock);
	const handler = runHandlers[event.type] as RunHandler | undefined;
	return handler ? handler(snapshot, run, event, clock) : skip('ignored', 'unknown run event');
}

function adoptSession(
	run: TrackerRunReceipt,
	session: TrackerSessionEvidence,
	{ policy, now }: { policy: TrackerDispatchPolicy; now: number },
	snapshot: TrackerDispatchSnapshot
) {
	if (
		run.state !== 'queued' ||
		run.dispatch_at === undefined ||
		!matchesSession(run, session, now)
	) {
		return skip('ignored', 'session does not match a queued reservation');
	}
	return recordRun(
		reviseRun(run, {
			state: 'running',
			session_id: session.id,
			...(session.tmux && { tmux: session.tmux }),
			started_at: session.startedAt,
			...(session.sourceRepo && { source_repo: session.sourceRepo }),
			...(session.sessionName && { session_name: session.sessionName }),
			failure_reason: null,
			startup_phase: 'started',
			startup_phase_at: session.startedAt,
			eta_at: run.eta_at ?? etaFor(snapshot.item, policy, now)
		}),
		recoveryStarted(snapshot.item, run)
	);
}

function recoveryStarted(item: TrackerDispatchSnapshot['item'], run: TrackerRunReceipt) {
	if (
		run.launch_source === 'recovery' &&
		item?.status === 'open' &&
		item.launch?.token === run.auto_token
	)
		return { status: 'in_progress' as const };
	return undefined;
}

function recordStartupFailure(
	snapshot: TrackerDispatchSnapshot,
	run: TrackerRunReceipt,
	event: Extract<TrackerDispatchEvent, { type: 'startup-failed' }>,
	clock: { policy: TrackerDispatchPolicy; now: number }
) {
	if (run.dispatch_at === undefined || (run.state !== 'queued' && run.state !== 'running')) {
		return skip('ignored', 'attempt is no longer starting');
	}
	if (event.pending) return recordPendingCause(run, event.reason, clock.now);
	return failRun(
		snapshot,
		run,
		{
			outcome: 'abandoned',
			reason: event.reason,
			exitCode: event.exitCode,
			startup: true,
			startupPhase: 'startup-failed'
		},
		clock
	);
}

/**
 * The session may still appear, so the cause waits on the reservation until it expires.
 * Producers redact and bound the cause (see trackerStartError); bound it again here.
 */
function recordPendingCause(run: TrackerRunReceipt, reason: string, now: number) {
	if (run.state !== 'queued') return skip('ignored', 'attempt is no longer starting');
	const bounded = reason.slice(0, 500);
	if (run.startup_phase === 'startup-failed' && run.failure_reason === bounded)
		return { result: { status: 'recorded', run } } as const;
	return recordRun(
		reviseRun(run, {
			failure_reason: bounded,
			startup_phase: 'startup-failed',
			startup_phase_at: now
		})
	);
}
