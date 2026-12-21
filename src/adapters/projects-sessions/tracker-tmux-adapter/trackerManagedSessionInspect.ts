import { join } from 'node:path';
import { setImmediate as yieldToHost } from 'node:timers/promises';
import {
	checkTrackerManagedReceipt,
	confirmManagedClaudeStartup,
	trackerManagedEvidence,
	trackerManagedToken
} from './trackerManagedLaunchReceipt';
import { managedSessionListing } from './trackerManagedSessionList';
import { probeManagedTmuxSession, trackerSocket } from './trackerManagedWorkerProcess';

export async function inspectManagedSessions(
	input: { directory: string; tmux: string; node: string; keys: readonly string[] },
	signal: AbortSignal
) {
	const { directory, tmux, node, keys } = input;
	const sessions = [];
	const unlisted = managedSessionListing(tmux, signal);
	for (const key of keys) {
		// Missing and unlisted sessions can complete entirely in microtasks.
		await yieldToHost(undefined, { signal });
		const session = await inspectManagedSession({ directory, tmux, node, key }, signal, unlisted);
		if (session) sessions.push(session);
	}
	return sessions;
}

export async function inspectManagedSession(
	{ directory, tmux, node, key }: { directory: string; tmux: string; node: string; key: string },
	signal: AbortSignal,
	unlisted?: ReturnType<typeof managedSessionListing>
) {
	const path = join(directory, trackerManagedToken(node, key));
	const record = checkTrackerManagedReceipt(path, node, key);
	if (!record) return undefined;
	const socket = trackerSocket(node, record.socket);
	const presence = (await unlisted?.(socket, record.tmux))
		? 'absent'
		: await probeManagedTmuxSession({ tmux, socket }, record.tmux, record.token, signal);
	const session = trackerManagedEvidence(path, record, presence);
	return session && record.checkClaudeStartup
		? confirmManagedClaudeStartup(
				{ path, receipt: record, tmux, socket, live: presence === 'live' },
				session,
				signal
			)
		: session;
}
