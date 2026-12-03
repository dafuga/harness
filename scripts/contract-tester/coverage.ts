// @harness-uid u_hznixgorbq
import { createHash } from 'node:crypto';
import { readContractCatalog } from '../../src/commands/development-tooling/contracts-command/readContractCatalog';
import { contractRows, coverageKind } from './coverageRules';
import type { CoverageEntry, CoverageModule } from './coverage.types';

const heading = 'id\tworkspace';

export async function estimateCoverage(root: string, inventoryPath: string) {
	const bytes = await Bun.file(inventoryPath).text();
	const frozen = readInventory(bytes);
	const entries = await readContractCatalog(root);
	const catalog = new Map(entries.map((entry) => [entry.id, entry]));
	const scenarios = scenarioOwners(entries);
	const modules = frozen.map(([unit, workspace]): CoverageModule => {
		const entry = catalog.get(unit);
		if (!entry || entry.manifest.status !== 'active')
			throw new Error(`Frozen unit missing or retired: ${unit}`);
		return {
			unit,
			workspace,
			kind: coverageKind(entry.kind),
			pairedExamples: authoredPairs(entry),
			rows: contractRows(entry, catalog, scenarios)
		};
	});
	return {
		schemaVersion: 1,
		inventorySha256: createHash('sha256').update(bytes).digest('hex'),
		groups: [...new Set(modules.map(({ kind }) => kind))].map((kind) =>
			summarize(
				kind,
				modules.filter((module) => module.kind === kind)
			)
		),
		total: summarize('Total', modules),
		modules
	};
}

function readInventory(bytes: string): [string, string][] {
	const [header, ...lines] = bytes.trimEnd().split(/\r?\n/);
	if (header !== heading || !lines.length)
		throw new Error('Expected frozen TSV with an id and workspace header.');
	const ids = new Set<string>();
	return lines.map((line) => {
		const [id, workspace, extra] = line.split('\t');
		if (!id || !workspace || extra !== undefined || ids.has(id))
			throw new Error('Malformed or duplicate frozen inventory row.');
		ids.add(id);
		return [id, workspace];
	});
}

function scenarioOwners(entries: CoverageEntry[]): Map<string, number> {
	const scenarios = new Map<string, number>();
	for (const entry of entries) {
		for (const scenario of new Set(entry.states.map((state) => state.scenario))) {
			scenarios.set(scenario, (scenarios.get(scenario) ?? 0) + 1);
		}
	}
	return scenarios;
}

function authoredPairs({ manifest }: CoverageEntry): number {
	return (manifest.helperContracts ?? [])
		.flatMap(({ examples }) => examples ?? [])
		.filter(({ call, input, output, error }) =>
			Boolean(
				call &&
				/^[\w$]+\(/.test(call) &&
				Array.isArray(input) &&
				(output !== undefined ||
					(error &&
						typeof error === 'object' &&
						!Array.isArray(error) &&
						'class' in error &&
						'message' in error))
			)
		).length;
}

function summarize(kind: string, modules: CoverageModule[]) {
	const rows = modules.flatMap((module) => module.rows);
	const gaps = new Map<string, number>();
	for (const { gap } of rows) if (gap) gaps.set(gap, (gaps.get(gap) ?? 0) + 1);
	return {
		kind,
		modules: modules.length,
		modulesWithFit: modules.filter((module) => module.rows.some(({ gap }) => !gap)).length,
		noRows: modules.filter((module) => !module.rows.length).length,
		pairedExamples: modules.reduce((total, module) => total + module.pairedExamples, 0),
		rows: rows.length,
		fit: rows.filter(({ gap }) => !gap).length,
		gaps: Object.fromEntries([...gaps].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])))
	};
}
