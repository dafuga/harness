import { reachableFiles } from './hubArchitectureGraph';
import { breaksLogicRule, breaksUiRule } from './hubArchitectureRules';
import type {
	HubAllowList,
	HubArchitectureCheck,
	HubArchitectureReport,
	HubSources
} from './hubArchitecture.types';
import type { AuditFinding } from './types';

export const HUB_ALLOW_LIST = 'harness.hub-architecture.json';

/** @pure The LOGIC and UI lists for code the Hub apps run; other workspaces' code is not counted. */
export function hubArchitectureReport(sources: HubSources): HubArchitectureReport {
	const files = [...reachableFiles(sources)].filter((path) => path.startsWith('packages/')).sort();
	return {
		reached: files.length,
		logic: files.filter((path) => breaksLogicRule(sources, path)),
		ui: files.filter((path) => breaksUiRule(sources, path))
	};
}

function listFindings(
	kind: keyof HubAllowList,
	found: readonly string[],
	allowed: HubAllowList,
	base: HubAllowList | undefined
): AuditFinding[] {
	const label = kind === 'ui' ? 'UI' : 'LOGIC';
	const listed = new Set(allowed[kind]);
	const violating = new Set(found);
	const merged = base && new Set(base[kind]);
	const finding = (path: string, message: string) => ({
		path,
		rule: 'hub-architecture',
		message
	});
	return [
		...found
			.filter((path) => !listed.has(path))
			.map((path) => finding(path, `New ${label} code outside factories and components.`)),
		...allowed[kind]
			.filter((path) => !violating.has(path))
			.map((path) => finding(path, `Remove from the ${label} allow-list: fixed or gone.`)),
		...allowed[kind]
			.filter((path) => merged && !merged.has(path))
			.map((path) => finding(path, `The ${label} allow-list may only shrink.`))
	];
}

/** @pure Holds the report to the allow-list and to the allow-list already on main. */
export function checkHubArchitecture(
	sources: HubSources,
	allowed: HubAllowList,
	base?: HubAllowList
): HubArchitectureCheck {
	const report = hubArchitectureReport(sources);
	return {
		...report,
		findings: [
			...listFindings('logic', report.logic, allowed, base),
			...listFindings('ui', report.ui, allowed, base)
		]
	};
}
