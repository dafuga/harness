import { commandFiles, commandViolations } from './hubArchitectureCommands';
import {
	APP_ENTRY,
	reachableFiles,
	WORKER_ENTRY
} from '../../commands/development-tooling/factory-command/FactoryReferenceCheckFactory.graph';
import { publicAccessFindings } from './hubArchitecturePublic';
import { breaksLogicRule, breaksUiRule } from './hubArchitectureRules';
import type {
	HubAllowList,
	HubArchitectureCheck,
	HubArchitectureReport,
	HubSources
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

function listFindings(
	kind: 'logic' | 'ui',
	found: readonly string[],
	allowed: HubAllowList,
	context: { base?: HubAllowList; firstCounted: ReadonlySet<string> }
): AuditFinding[] {
	const { base, firstCounted } = context;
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
			.filter((path) => merged && !merged.has(path) && !firstCounted.has(path))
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

function firstWorkerFiles(sources: HubSources, base?: HubAllowList): Set<string> {
	if (!base || base.workers) return new Set();
	const app = new Set(runFiles(sources, [APP_ENTRY]));
	return new Set(workerFiles(sources).filter((path) => !app.has(path)));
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
	// Once: files only a Worker runs may join the lists until main's list counts the Workers.
	const listContext = { base, firstCounted: firstWorkerFiles(sources, base) };
	return {
		...report,
		findings: [
			...(base?.workers && !allowed.workers ? [workersRemoved] : []),
			...listFindings('logic', report.logic, allowed, listContext),
			...listFindings('ui', report.ui, allowed, listContext),
			...publicAccessFindings(sources),
			...commandFindings(sources, report.commands, allowed.commands ?? {}, {
				base: base?.commands,
				previous: previous?.commands
			})
		]
	};
}
