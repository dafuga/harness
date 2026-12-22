// @harness-uid u_kw7hf3onif
import { existsSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import {
	parseScript,
	reachableFiles,
	readImports,
	resolveImport
} from './FactoryReferenceCheckFactory.graph';
import { readHubSources } from './FactoryReferenceCheckFactory.sources';
import type { HubSources } from '../../../audit/development-tooling/hubArchitecture.types';
import type { FactoryHostUse } from './factoryReferenceSnapshot.types';

const HUB_CONTRACTS_PATH = 'packages/reports/src/lib/projects-sessions/hub-home/hubContracts.json';

const RE_EXPORT = /export\s+(?!type\b)(?:\*|\{[^}]*\})\s*from\s*['"]([^'"]+)['"]/g;

/** The two command factories are written by hand, so their command file is their built form. */
const COMMAND_RUNNERS = {
	FactoryPlanFactory: 'factoryPlanRunner.ts',
	FactoryBuildFactory: 'factoryBuildRunner.ts'
};

export function commandBuiltFactories(root: string): string[] {
	const folder = join(root, 'src/commands/development-tooling/factory-command');
	return Object.entries(COMMAND_RUNNERS)
		.filter(([, runner]) => existsSync(join(folder, runner)))
		.map(([name]) => name);
}

/** @pure The factory's modules, its parts and the modules it re-exports as its public surface. */
export function factoryModules(sources: HubSources, factory: string): Set<string> {
	const wanted = factory.toLowerCase();
	const own = [...sources.files.keys()].filter(
		(path) => posix.basename(path).split('.')[0].toLowerCase() === wanted
	);
	const exported = own.flatMap((path) =>
		[...(sources.files.get(path) ?? '').matchAll(RE_EXPORT)].map((match) =>
			resolveImport(sources, path, match[1])
		)
	);
	return new Set([...own, ...exported.filter((path): path is string => !!path)]);
}

/** @pure Whether `host` imports, as a value, one of the factory's modules. */
function importsFactory(sources: HubSources, host: string, factory: string): boolean {
	const wanted = factoryModules(sources, factory);
	const tree = parseScript(host, sources.files.get(host) ?? '');
	return readImports(tree).some((next) => {
		if (next.typeOnly) return false;
		const target = resolveImport(sources, host, next.specifier);
		return !!target && wanted.has(target);
	});
}

/** Checks each host module the Hub contracts name against the app's real imports. */
export function collectHostUse(root: string): Record<string, FactoryHostUse> | undefined {
	const path = join(root, HUB_CONTRACTS_PATH);
	if (!existsSync(path)) return undefined;
	const { hosts } = JSON.parse(readFileSync(path, 'utf8')) as { hosts?: Record<string, string> };
	if (!hosts) return undefined;
	const sources = readHubSources(root);
	const live = reachableFiles(sources);
	return Object.fromEntries(
		Object.entries(hosts).map(([factory, host]) => [
			factory,
			{ host, live: live.has(host), uses: importsFactory(sources, host, factory) }
		])
	);
}
