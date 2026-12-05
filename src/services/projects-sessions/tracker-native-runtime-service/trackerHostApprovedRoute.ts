// @harness-uid u_bl6xl2h4a3
import { statSync } from 'node:fs';
import type { TrackerHostRepository } from './nativeTrackerHostEffects.types';
import type { TrackerHostRouteItem, TrackerHostTarget } from './trackerHostLaunch.types';

const macNodes = new Set(['daniel-primary-mbp', 'harbor-mbp-2']);

export function approvedHostRoute(
	item: TrackerHostRouteItem,
	repositories: ReadonlyMap<string, TrackerHostRepository>,
	node: string,
	opsWorkdir?: string
): TrackerHostTarget | undefined {
	const project = (item.project ?? item.agent)?.toLowerCase();
	const route = project
		? repositories.get(project)
		: [...repositories.values()].find(({ repo }) => item.repo === repo);
	if (!route) return approvedOpsWorkdir(item, node, opsWorkdir);
	if (item.repo && item.repo !== route.repo) return undefined;
	return route.platform !== 'macos' || macNodes.has(node) ? route : undefined;
}

function approvedOpsWorkdir(item: TrackerHostRouteItem, node: string, workdir?: string) {
	if (item.repo || item.project || !workdir || !macNodes.has(node)) return undefined;
	if (statSync(workdir, { throwIfNoEntry: false })?.isDirectory())
		return { workdir, platform: 'macos' } as const;
	return undefined;
}
