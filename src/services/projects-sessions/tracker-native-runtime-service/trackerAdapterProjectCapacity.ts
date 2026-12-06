// @harness-uid u_bl6xl2h4a3
import { statfsSync } from 'node:fs';
import { trackerRouteBackend } from './trackerHostLaunchPort';
import type {
	TrackerHostLaunchConfig,
	TrackerHostRepository
} from './nativeTrackerHostEffects.types';

export function adapterProjectCapacity(
	config: TrackerHostLaunchConfig,
	repositories: ReadonlyMap<string, TrackerHostRepository>
) {
	const projects: Record<string, { freePct: number; freeGB: number }> = {};
	if (!('managed' in config)) return projects;
	for (const [project, route] of repositories) {
		if (!canAdvertiseAdapterRoute(config.managed, route)) continue;
		try {
			const disks = [statfsSync(route.repo), statfsSync(config.managed.stateDirectory)];
			projects[project] = {
				freeGB: Math.floor(Math.min(...disks.map(({ bavail, bsize }) => (bavail * bsize) / 1e9))),
				freePct: Math.floor(Math.min(...disks.map(({ bavail, blocks }) => (100 * bavail) / blocks)))
			};
		} catch {
			// A host without its checkout or worktree filesystem cannot take the task.
		}
	}
	return projects;
}

function canAdvertiseAdapterRoute(
	config: Extract<TrackerHostLaunchConfig, { managed: unknown }>['managed'],
	route: TrackerHostRepository
) {
	return trackerRouteBackend(route) === 'native'
		? process.platform === (route.platform === 'macos' ? 'darwin' : 'linux') &&
				Boolean(config.native)
		: process.platform === 'linux' && Boolean(config.docker);
}
