import { commandFiles, commandViolations, lineCount } from './hubArchitectureCommands';
import {
	APP_ENTRY,
	reachableFiles,
	WORKER_ENTRY
} from '../../commands/development-tooling/factory-command/FactoryReferenceCheckFactory.graph';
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

const runFiles = (sources: HubSources, entries: RegExp[], folder = /^packages\//) =>
	[...reachableFiles(sources, entries)].filter((path) => folder.test(path)).sort();

/** Workers ship what they load, so their files under root src/ count too. */
const workerFiles = (sources: HubSources) => runFiles(sources, [WORKER_ENTRY], /^(packages|src)\//);

/** @pure The LOGIC and UI lists for code the Hub apps and Cloudflare Workers run, and the COMMAND list for the build tools. */
export function hubArchitectureReport(sources: HubSources): HubArchitectureReport {
	const commands = commandViolations(sources);
	const files = [
		...new Set([...runFiles(sources, [APP_ENTRY, WORKER_ENTRY]), ...workerFiles(sources)])
	].sort();
	return {
		reached: files.length,
		// A file on the COMMAND list is already counted there.
		logic: files.filter((path) => !(path in commands) && breaksLogicRule(sources, path)),
		ui: files.filter((path) => breaksUiRule(sources, path)),
		commands
	};
}

const workersRemoved: AuditFinding = {
	rule: 'hub-architecture',
	path: 'harness.hub-architecture.json',
	message: 'Keep "workers": true; without it files only a Worker runs could join the lists again.'
};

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

/** @pure Files on the list, or on the list of the branch this one goes into, that still exist but that the check no longer reaches. */
export function unreachedCommands(sources: HubSources, listed: readonly string[]): Set<string> {
	const reached = commandFiles(sources);
	return new Set(listed.filter((path) => sources.files.has(path) && !reached.has(path)));
}

/** @pure Accepts an older array-shaped base allow-list during transition to line-limit maps. */
function baseLimits(base: LineLimits | readonly string[] | undefined): LineLimits | undefined {
	if (!base) return undefined;
	return Array.isArray(base) ? Object.fromEntries(base.map((path) => [path, Infinity])) : base;
}

/** @pure Holds one list's loose files to their line limits and to the limits on main. */
function listFindings(
	label: keyof typeof WORDING,
	found: LineLimits,
	allowed: LineLimits,
	options: {
		base?: LineLimits | readonly string[];
		firstCounted?: ReadonlySet<string>;
		lost?: ReadonlySet<string>;
	} = {}
): AuditFinding[] {
	const base = baseLimits(options.base);
	const firstCounted = options.firstCounted ?? new Set<string>();
	const lost = options.lost ?? new Set<string>();
	const finding = (path: string, message: string) => ({
		path,
		rule: 'hub-architecture',
		message
	});
	const { added, grown } = WORDING[label];
	const unreached = 'The check no longer reaches this file: keep it checked with a kept root.';
	return [
		...Object.entries(found).flatMap(([path, lines]) => {
			if (!(path in allowed)) return [finding(path, added)];
			return lines > allowed[path] ? [finding(path, grown)] : [];
		}),
		...Object.keys(allowed)
			.filter((path) => !(path in found) && !lost.has(path))
			.map((path) => finding(path, `Remove from the ${label} allow-list: fixed or gone.`)),
		...[...lost].sort().map((path) => finding(path, unreached)),
		...Object.entries(allowed)
			.filter(([path, lines]) => base && !firstCounted.has(path) && !(lines <= (base[path] ?? 0)))
			.map(([path]) => finding(path, `The ${label} allow-list may only shrink.`))
	];
}

/** @pure Files only a Worker runs, allowed to join once until main's list counts Workers. */
function firstCountedWorkerFiles(sources: HubSources, base?: HubAllowList): Set<string> {
	if (!base || base.workers) return new Set();
	const app = new Set(runFiles(sources, [APP_ENTRY]));
	return new Set(workerFiles(sources).filter((path) => !app.has(path)));
}

function workerFlagFindings(allowed: HubAllowList, base?: HubAllowList): AuditFinding[] {
	return base?.workers && !allowed.workers ? [workersRemoved] : [];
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
	const sized = (paths: string[]) =>
		Object.fromEntries(paths.map((path) => [path, lineCount(sources, path)]));
	const first = firstCountedWorkerFiles(sources, base);
	const allowedCommands = allowed.commands ?? {};
	const lost = unreachedCommands(sources, [
		...Object.keys(previous?.commands ?? {}),
		...Object.keys(allowedCommands)
	]);
	return {
		...report,
		findings: [
			...workerFlagFindings(allowed, base),
			...listFindings('LOGIC', sized(report.logic), allowed.logic, {
				base: base?.logic,
				firstCounted: first
			}),
			...listFindings('UI', sized(report.ui), allowed.ui, {
				base: base?.ui,
				firstCounted: first
			}),
			...listFindings('COMMAND', report.commands, allowedCommands, {
				base: base?.commands,
				lost
			})
		]
	};
}
