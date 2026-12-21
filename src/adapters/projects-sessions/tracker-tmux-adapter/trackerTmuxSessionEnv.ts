import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { TrackerRunReceipt } from '../../../services/agents-providers/TrackerDispatcherService.types';
import { runTrackerHostCommand } from '../tracker-host-process-adapter/trackerHostCommand';
import type { TrackerManagedReceipt } from './trackerManagedHostLauncher.types';

export function managedTmuxEnvironment(
	tmux: string,
	socket: string,
	name: string,
	signal: AbortSignal
) {
	return runTrackerHostCommand(
		tmux,
		['-L', socket, 'show-environment', '-t', `=${name}`, 'HARNESS_TRACKER_ATTEMPT'],
		signal
	);
}

export function missingTmuxSession(stderr: string, name: string): boolean {
	return (
		stderr.trim() === `no such session: =${name}` ||
		stderr.trim() === `can't find session: =${name}` ||
		/^(?:no server running on |no sessions$|error connecting to .+ \(No such file or directory\)$)/.test(
			stderr.trim()
		)
	);
}

export function cleanupAbsentManagedRun(
	record: TrackerManagedReceipt | undefined,
	run: TrackerRunReceipt,
	name: string,
	path: string
) {
	if (record?.itemId === run.item_id && record.runId === run.id && record.tmux === name)
		requestResourceCleanup(path);
}

export function requestResourceCleanup(attempt: string) {
	const directory = join(attempt, 'hygiene');
	if (existsSync(directory)) writeFileSync(join(directory, 'closing'), '', { mode: 0o600 });
}

export function managedSessionAbsent(result: { code: number; stderr: string }, name: string) {
	return result.code === 1 && missingTmuxSession(result.stderr, name);
}
