import { commandFiles, commandViolations } from './hubArchitectureCommands';
import { reachableFiles } from '../../commands/development-tooling/factory-command/FactoryReferenceCheckFactory.graph';
import { breaksLogicRule, breaksUiRule } from './hubArchitectureRules';
import type {
	HubAllowList,
	HubArchitectureCheck,
	HubArchitectureReport,
	HubSources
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

function listFindings(
	kind: 'logic' | 'ui',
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

/**
 * @pure Files on the list, or on the list of the branch this one goes into, that still exist but
 * that the check no longer reaches. They are not cleaned up, so they may not leave the list.
 */
export function unreachedCommands(sources: HubSources, listed: readonly string[]): Set<string> {
	const reached = commandFiles(sources);
	return new Set(listed.filter((path) => sources.files.has(path) && !reached.has(path)));
}

function commandFindings(
	sources: HubSources,
	found: Record<string, number>,
	allowed: Record<string, number>,
	lists: { base?: Record<string, number>; previous?: Record<string, number> }
): AuditFinding[] {
	const { base, previous = {} } = lists;
	const lost = unreachedCommands(sources, Object.keys({ ...previous, ...allowed }));
	const finding = (path: string, message: string) => ({
		path,
		rule: 'hub-architecture',
		message
	});
	const unreached = 'The check no longer reaches this file: keep it checked with a kept root.';
	const grown = 'Command code outside factories grew; write it as a factory step.';
	return [
		...Object.entries(found).flatMap(([path, lines]) => {
			if (!(path in allowed)) return [finding(path, 'New COMMAND code outside factories.')];
			return lines > allowed[path] ? [finding(path, grown)] : [];
		}),
		...Object.keys(allowed)
			.filter((path) => !(path in found) && !lost.has(path))
			.map((path) => finding(path, 'Remove from the COMMAND allow-list: fixed or gone.')),
		...[...lost].sort().map((path) => finding(path, unreached)),
		...Object.entries(allowed)
			.filter(([path, lines]) => base && !(lines <= (base[path] ?? 0)))
			.map(([path]) => finding(path, 'The COMMAND allow-list may only shrink.'))
	];
}

/**
 * @pure Holds the report to the allow-list and to the allow-list already on main. `previous` is the
 * list of the branch this one goes into: none of its command files may drop out of the check.
 */
export function checkHubArchitecture(
	sources: HubSources,
	allowed: HubAllowList,
	base?: HubAllowList,
	previous = base
): HubArchitectureCheck {
	const report = hubArchitectureReport(sources);
	return {
		...report,
		findings: [
			...listFindings('logic', report.logic, allowed, base),
			...listFindings('ui', report.ui, allowed, base),
			...commandFindings(sources, report.commands, allowed.commands ?? {}, {
				base: base?.commands,
				previous: previous?.commands
			})
		]
	};
}
