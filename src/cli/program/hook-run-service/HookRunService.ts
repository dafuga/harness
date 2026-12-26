// @harness-uid u_o3qsjcczaz
import type { HookOutcome } from './HookRunService.types';
import { pushedRefs } from './pushedRefs';
import { historyAttach } from '../../../workflows/git-source-history/runHistory';
import {
	verifyCheck,
	verifyRun
} from '../../../workflows/verification-evidence/run-verify/runVerify';
import { guardWorkflowEditsBeforePush } from '../../../services/projects-sessions/tracker-native-runtime-service/trackerWorkflowPushGuard';
import type { WorkflowPushAuthEntry } from '../../../services/projects-sessions/tracker-native-runtime-service/trackerWorkflowPushProbe.types';

/**
 * The pre-push gate. Each source commit about to be pushed must be proven by a passing record;
 * when it has none, the exact commit is verified in a clean snapshot, so uncommitted work in
 * the worktree plays no part. Whatever the outcome, the record is then attached.
 */
export class HookRunService {
	constructor(
		private readonly root: string,
		private readonly workflowProbe?: (cwd: string) => Promise<WorkflowPushAuthEntry | undefined>
	) {}

	async prePush(input: string): Promise<HookOutcome> {
		const outcome: HookOutcome = { verified: [], blocked: [] };
		const remoteByCommit = parseRemoteBases(input);
		for (const commit of pushedRefs(input)) {
			const workflowFailure = await this.workflowPushFailure(commit, remoteByCommit.get(commit));
			if (workflowFailure) {
				outcome.blocked.push({ commit, failures: [workflowFailure] });
				continue;
			}
			const proven = await this.proven(commit);
			const record = proven ?? (await this.verify(commit));
			await historyAttach({ root: this.root, commit, record: record.id });
			if (record.failures.length === 0) outcome.verified.push({ commit, record: record.id });
			else outcome.blocked.push({ commit, failures: record.failures });
		}
		return outcome;
	}

	/** Block workflow-file pushes before Git contacts GitHub when push authorization is absent or unknown. */
	private async workflowPushFailure(
		commit: string,
		remoteBase?: string
	): Promise<string | undefined> {
		const bases = [remoteBase, 'origin/HEAD', `${commit}^`].filter((b): b is string => Boolean(b));
		for (const base of bases) {
			try {
				const guard = await guardWorkflowEditsBeforePush({
					cwd: this.root,
					base,
					head: commit,
					probe: this.workflowProbe
				});
				return guard.allowed ? undefined : guard.reason;
			} catch {
				// Try next fallback base (e.g. initial commit or missing origin/HEAD).
			}
		}
		return undefined;
	}

	/** The record that already proves the commit, if a stored one does. */
	private async proven(commit: string): Promise<{ id: string; failures: string[] } | undefined> {
		const report = await verifyCheck({ root: this.root, commit }).catch(() => undefined);
		return report?.status === 'passed' ? { id: report.record, failures: [] } : undefined;
	}

	/** Verifies the commit now; a failed run is kept and reported, never turned into a pass. */
	private async verify(commit: string): Promise<{ id: string; failures: string[] }> {
		const { record } = await verifyRun({ root: this.root, commit });
		const failures = record.status === 'passed' ? [] : record.failures;
		const unexplained = record.status === 'failed' && failures.length === 0;
		return { id: record.id, failures: unexplained ? ['verification failed'] : failures };
	}
}

export type { HookOutcome } from './HookRunService.types';

function parseRemoteBases(input: string): Map<string, string> {
	const map = new Map<string, string>();
	for (const line of input.split('\n')) {
		const parts = line.trim().split(/\s+/);
		if (parts.length === 4 && !/^0+$/.test(parts[3])) map.set(parts[1], parts[3]);
	}
	return map;
}
