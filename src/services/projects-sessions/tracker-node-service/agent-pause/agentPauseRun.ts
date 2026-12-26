// @harness-uid u_gvqtr5mdwv
import type { TrackerRunReadRepository } from '../../../../repositories/projects-sessions/TrackerRunReadRepository';
import type { AgentRun } from './agentPause.types';

/** The run the tracker's own launcher started on this computer, or why it must not be touched. */
export function launchedRun(
	runs: Pick<TrackerRunReadRepository, 'activeLocal'>,
	target: { id: number; itemId: string; startedAt: number }
): AgentRun | { refusal: string } {
	const row = runs
		.activeLocal()
		.find(
			(run) =>
				run.id === target.id &&
				run.item_id === target.itemId &&
				run.started_at === target.startedAt &&
				run.state === 'running'
		) as { tmux?: string | null; session_id?: string | null; cli?: string } | undefined;
	if (!row) return { refusal: 'the run is no longer running here' };
	const { tmux, session_id: token, cli } = row;
	if (tmux === 'cos') return { refusal: 'Chief of Staff is never paused' };
	const name = `auto-${target.itemId.slice(0, 6)}-r${target.id}`;
	if (tmux !== name || !/^[a-f0-9]{64}$/.test(token ?? ''))
		return { refusal: 'the tracker did not start this session' };
	if (cli !== 'claude' && cli !== 'codex')
		return { refusal: `the current step of a ${cli ?? 'unknown'} session cannot be determined` };
	return { ...target, tmux, token: token as string, cli };
}

/** Briefs and item text that name this run as the one that merges. */
export function namesMergeOwner(text: string, run: AgentRun): boolean {
	const self = `(?:${run.itemId.slice(0, 6)}[a-z0-9]*|${run.tmux}|this session)`;
	return [
		/\b(?:you are|you're) (?:also )?(?:the )?(?:named )?merge[- ]owner\b/i,
		new RegExp(`\\bmerge[- ]owner\\s*(?:is|:|=)\\s*(?:you\\b|${self})`, 'i'),
		new RegExp(`${self}\\b[^\\n]{0,40}\\b(?:is|as) (?:the )?(?:named )?merge[- ]owner\\b`, 'i')
	].some((pattern) => pattern.test(text));
}
