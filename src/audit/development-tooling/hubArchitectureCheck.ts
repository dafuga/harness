import { commandViolations, lineCount } from './hubArchitectureCommands';
import { reachableFiles } from './hubArchitectureGraph';
import { breaksLogicRule, breaksUiRule } from './hubArchitectureRules';
import type {
	HubAllowList,
	HubArchitectureCheck,
	HubArchitectureReport,
	HubSources,
	LineLimits
} from './hubArchitecture.types';
import type { AuditFinding } from './types';

export const HUB_ALLOW_LIST = 'harness.hub-architecture.json';

/** @pure The LOGIC and UI lists for code the Hub apps run, and the COMMAND list for the build tools. */
export function hubArchitectureReport(sources: HubSources): HubArchitectureReport {
	const files = [...reachableFiles(sources)].filter((path) => path.startsWith('packages/')).sort();
	return {
		reached: files.length,
		logic: files.filter((path) => breaksLogicRule(sources, path)),
		ui: files.filter((path) => breaksUiRule(sources, path)),
		commands: commandViolations(sources)
	};
}

const WORDING = {
	LOGIC: {
		added: 'New LOGIC code outside factories and components.',
		grown: 'LOGIC code outside factories and components grew; write it as a factory step.'
	},
	UI: {
		added: 'New UI code outside factories and components.',
		grown: 'UI code outside factories and components grew; move it into them.'
	},
	COMMAND: {
		added: 'New COMMAND code outside factories.',
		grown: 'Command code outside factories grew; write it as a factory step.'
	}
};

/** @pure Holds one list's loose files to their line limits and to the limits on main. */
function listFindings(
	label: keyof typeof WORDING,
	found: LineLimits,
	allowed: LineLimits,
	base: LineLimits | undefined
): AuditFinding[] {
	const finding = (path: string, message: string) => ({
		path,
		rule: 'hub-architecture',
		message
	});
	const { added, grown } = WORDING[label];
	return [
		...Object.entries(found).flatMap(([path, lines]) => {
			if (!(path in allowed)) return [finding(path, added)];
			return lines > allowed[path] ? [finding(path, grown)] : [];
		}),
		...Object.keys(allowed)
			.filter((path) => !(path in found))
			.map((path) => finding(path, `Remove from the ${label} allow-list: fixed or gone.`)),
		...Object.entries(allowed)
			.filter(([path, lines]) => base && !(lines <= (base[path] ?? 0)))
			.map(([path]) => finding(path, `The ${label} allow-list may only shrink.`))
	];
}

/** @pure Holds the report to the allow-list and to the allow-list already on main. */
export function checkHubArchitecture(
	sources: HubSources,
	allowed: HubAllowList,
	base?: HubAllowList
): HubArchitectureCheck {
	const report = hubArchitectureReport(sources);
	const sized = (paths: string[]) =>
		Object.fromEntries(paths.map((path) => [path, lineCount(sources, path)]));
	return {
		...report,
		findings: [
			...listFindings('LOGIC', sized(report.logic), allowed.logic, base?.logic),
			...listFindings('UI', sized(report.ui), allowed.ui, base?.ui),
			...listFindings('COMMAND', report.commands, allowed.commands ?? {}, base?.commands)
		]
	};
}
