import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import {
	parseScript,
	reachableFiles,
	readImports,
	resolveImport
} from '../src/commands/development-tooling/factory-command/FactoryReferenceCheckFactory.graph';
import { factoryModules } from '../src/commands/development-tooling/factory-command/FactoryReferenceCheckFactory.hosts';
import { readHubSources } from '../src/commands/development-tooling/factory-command/FactoryReferenceCheckFactory.sources';

/** Listed factories nothing runs: the commands run FactoryPlanFactory and FactoryBuildFactory. Only shrinks. */
const NOT_USED_YET = ['BuildFactory', 'PlanFactory'];
/** The command line and the tracker service, the entry points beside the apps. */
const SERVICE_ENTRIES = [
	'src/cli/index.ts',
	'packages/tracker-hub/src/lib/projects-sessions/protocol/productionWorker.ts'
];
const CONTRACTS = 'packages/reports/src/lib/projects-sessions/hub-home/hubContracts.json';

it('uses every factory the Hub design lists, from the apps, the command line or the tracker', () => {
	const sources = readHubSources(process.cwd());
	const read = new Map<string, string[]>();
	const imports = (path: string) => {
		const known = read.get(path);
		if (known) return known;
		const found = readImports(parseScript(path, sources.files.get(path) ?? '')).flatMap((next) => {
			const target = next.typeOnly ? undefined : resolveImport(sources, path, next.specifier);
			return target ? [target] : [];
		});
		read.set(path, found);
		return found;
	};
	const live = reachableFiles(sources);
	const queue = [...live, ...SERVICE_ENTRIES];
	const seen = new Set<string>();
	for (let path = queue.pop(); path; path = queue.pop())
		if (!seen.has(path)) (seen.add(path), queue.push(...imports(path)));
	const listed = Object.keys(JSON.parse(readFileSync(CONTRACTS, 'utf8')).contracts).filter((name) =>
		name.endsWith('Factory')
	);
	const unused = listed.filter((name) => {
		const own = factoryModules(sources, name);
		const run = new RegExp(`(runFactory\\(\\s*|name: )'${name}'`);
		return ![...seen].some(
			(path) =>
				!own.has(path) &&
				(run.test(sources.files.get(path) ?? '') || imports(path).some((next) => own.has(next)))
		);
	});
	expect(listed.length).toBeGreaterThan(50);
	expect(unused.sort()).toEqual(NOT_USED_YET);
}, 180_000);
