// @harness-uid u_fyf7e7kyi5
import { runTrackerHostCommand } from '../tracker-host-process-adapter/trackerHostCommand';
import type { TrackerManagedPresence } from './trackerManagedHostLauncher.types';
import { managedTmuxEnvironment, missingTmuxSession } from './trackerTmuxClose';

export async function probeManagedTmuxSession(
	{ tmux, socket }: { tmux: string; socket: string },
	name: string,
	token: string | undefined,
	signal: AbortSignal
): Promise<TrackerManagedPresence> {
	const result = await managedTmuxEnvironment(tmux, socket, name, signal);
	if (token && result.code === 0 && result.stdout.trim() === `HARNESS_TRACKER_ATTEMPT=${token}`)
		return probeManagedPanes({ tmux, socket }, name, signal);
	return result.code === 1 && missingTmuxSession(result.stderr, name) ? 'absent' : 'unknown';
}

/** A retained dead pane keeps the session environment after its worker has exited. */
async function probeManagedPanes(
	{ tmux, socket }: { tmux: string; socket: string },
	name: string,
	signal: AbortSignal
): Promise<TrackerManagedPresence> {
	const result = await runTrackerHostCommand(
		tmux,
		['-L', socket, 'list-panes', '-s', '-t', `=${name}:`, '-F', '#{pane_dead}'],
		signal
	);
	const statuses = result.stdout.trim().split('\n');
	if (result.code !== 0 || !statuses.every((status) => status === '0' || status === '1'))
		return 'unknown';
	return statuses.includes('0') ? 'live' : 'absent';
}
