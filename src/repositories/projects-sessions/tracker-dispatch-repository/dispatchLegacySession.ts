// @harness-uid u_ksy76trvsj
import type {
	TrackerRunReceipt,
	TrackerSessionEvidence
} from '../../../services/agents-providers/TrackerDispatcherService.types';
import { attemptKey } from '../../../services/agents-providers/tracker-dispatcher-service/launchEligibility';

export function validLegacySession(
	run: TrackerRunReceipt,
	session: TrackerSessionEvidence
): boolean {
	return (
		(run.state === 'running' || run.state === 'verifying') &&
		run.started_at !== null &&
		session.key === attemptKey(run) &&
		Boolean(session.id) &&
		session.tmux === run.tmux &&
		session.startedAt >= run.started_at - 60_000 &&
		session.startedAt <= run.started_at + 1_000
	);
}
