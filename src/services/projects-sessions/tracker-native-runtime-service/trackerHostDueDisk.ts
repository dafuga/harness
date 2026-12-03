// @harness-uid u_bl6xl2h4a3
import { statfsSync } from 'node:fs';
import type {
	TrackerHostAdapterConfig,
	TrackerHostLaunchConfig
} from './nativeTrackerHostEffects.types';
import type { TrackerHostTarget } from './trackerHostLaunch.types';

function trackerAdapterDiskHold(
	path: string,
	{ freePct, freeGB }: NonNullable<TrackerHostAdapterConfig['dueDisk']>
): string | null {
	try {
		const fs = statfsSync(path);
		const available = fs.bavail * fs.bsize;
		const percent = (100 * fs.bavail) / fs.blocks;
		if (!Number.isFinite(available) || !Number.isFinite(percent))
			return 'Tracker adapter disk sample unavailable';
		return available / 1e9 < freeGB || percent < freePct
			? 'Tracker adapter due launch is held by its disk thresholds'
			: null;
	} catch {
		return 'Tracker adapter disk sample unavailable';
	}
}

export function adapterDueDisk(
	owner: string | null | undefined,
	node: string,
	adapter?: TrackerHostAdapterConfig
) {
	return owner === node ? adapter?.dueDisk : undefined;
}

export function dueDiskHold(
	source: string,
	{
		config,
		route,
		dueDisk
	}: {
		config: TrackerHostLaunchConfig;
		route: TrackerHostTarget;
		dueDisk: TrackerHostAdapterConfig['dueDisk'];
	}
) {
	if (source !== 'due' || !dueDisk) return null;
	const repoHold = trackerAdapterDiskHold('workdir' in route ? route.workdir : route.repo, dueDisk);
	if (repoHold || 'driver' in config) return repoHold;
	return trackerAdapterDiskHold(config.managed.stateDirectory, dueDisk);
}
