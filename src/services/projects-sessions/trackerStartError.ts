// @harness-uid u_44qijhmp62
import { redactSecrets } from '../../utils/agents-providers/redactSecrets';
import type {
	TrackerDispatcherService,
	TrackerDispatchEvent,
	TrackerRunReceipt
} from '../agents-providers/TrackerDispatcherService';

/** A bounded, redacted cause for a start call that threw. */
export function trackerStartError(message: string) {
	const reason = redactSecrets(message).slice(0, 500);
	return { type: 'startup-failed', pending: true, reason } as const;
}

/** The session may still appear, so record why none has yet, or that none has been seen. */
export async function awaitStartEvidence(
	{
		waits,
		dispatcher
	}: {
		waits: Map<string, { token: string; reason: string }>;
		dispatcher: TrackerDispatcherService;
	},
	run: TrackerRunReceipt,
	thrown: Extract<TrackerDispatchEvent, { type: 'startup-failed' }> | undefined
) {
	const cause = thrown ? `: ${thrown.reason}` : '';
	waits.set(run.item_id, {
		token: run.auto_token,
		reason: `waiting for host startup evidence${cause}`
	});
	// Persist the phase on the receipt, not only in-memory waits, so expiry can name it.
	await dispatcher.record(run.item_id, run, thrown ?? { type: 'startup-progress' });
	return false;
}

export function launchCompletionInstructions(itemId: string): string {
	return [
		'## Completion and worktree cleanup',
		'',
		`After verification passes, run \`tracker done ${itemId.slice(0, 6)} --note "<result, PR link, tests run>"\` first and verify it succeeds.`,
		'Remove a task-owned worktree only as the final step, after leaving it and only when authorized.',
		'Never remove your current working directory. Leave cleanup to the launcher or a separate session if you are still in the worktree.'
	].join('\n');
}
