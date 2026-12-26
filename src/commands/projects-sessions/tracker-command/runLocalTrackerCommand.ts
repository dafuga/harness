// @harness-uid u_tli3kgnifh
import type { TrackerNodeConfig } from '../../../services/projects-sessions/tracker-node-service/trackerNodeConfig.types';

/** Local administration and managed-run commands that own their request lifecycle. */
export function runLocalTrackerCommand(
	args: string[],
	config: TrackerNodeConfig
): Promise<number> | undefined {
	const [command, mode] = args;
	if (command === 'land' || command === 'claim' || command === 'replay')
		return import('./runTrackerCoordination').then(({ runTrackerCoordination }) =>
			runTrackerCoordination(args, config)
		);
	if (command === 'backup' && (mode === 'verify' || mode === 'restore'))
		return import('./runLocalTrackerBackup').then(({ runLocalTrackerBackup }) =>
			runLocalTrackerBackup(args.slice(1), config)
		);
	if (command === 'host-work')
		return import('./runTrackerHostWork').then(({ runTrackerHostWork }) =>
			runTrackerHostWork(args.slice(1), config)
		);
	if (command === 'web-push')
		return import('./runLocalTrackerWebPush').then(({ runLocalTrackerWebPush }) =>
			runLocalTrackerWebPush(args.slice(1), config)
		);
	return undefined;
}
