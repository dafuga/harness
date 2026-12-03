// @harness-uid u_fyf7e7kyi5
import { runTrackerHostCommand } from '../tracker-host-process-adapter/trackerHostCommand';
import { missingTmuxSession } from './trackerTmuxClose';

/**
 * Every attempt that ever ended blocked is inspected on every tick, so one probe each outgrows
 * the tick deadline. List each socket once; only a listed name still needs its own probe.
 */
export function managedSessionListing(tmux: string, signal: AbortSignal) {
	const sockets = new Map<string, Promise<ReadonlySet<string> | undefined>>();
	return async (socket: string, name: string): Promise<boolean> => {
		const listing = sockets.get(socket) ?? listSessions(tmux, socket, signal);
		sockets.set(socket, listing);
		return (await listing)?.has(name) === false;
	};
}

/** Undefined when tmux cannot say, which leaves each name to its own probe. */
async function listSessions(tmux: string, socket: string, signal: AbortSignal) {
	const result = await runTrackerHostCommand(
		tmux,
		['-L', socket, 'list-sessions', '-F', '#{session_name}'],
		signal
	);
	if (result.code === 0) return new Set(result.stdout.split('\n'));
	const noServer = result.code === 1 && missingTmuxSession(result.stderr, '');
	return noServer ? new Set<string>() : undefined;
}
