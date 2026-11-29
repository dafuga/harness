// @harness-uid u_5xyk6edmo2
import type { Sides } from './impactSeeds.types';
import { isDeepStrictEqual } from 'node:util';
import type { ImpactSeeds } from '../../../utils/reports-media/impactSeeds';
import type { ImpactSide } from '../../../core/development-tooling/impactTypes';
import type { FileClass, UncertainNode } from '../../../core/development-tooling/sourceTypes';
import {
	scenariosDirectory,
	unitsConfigFile,
	unitsDirectory
} from '../../../core/development-tooling/unitsConfig';
import { classifyPath } from '../../../utils/accounts-access/classify-path/classifyPath';
import type { TreeChange } from '../../../utils/reports-media/treeChanges';
import {
	verifyConfigFile,
	verifyConfigSchema
} from '../../../core/verification-evidence/verifyTypes';

/** Turns changed paths into kernel seeds, never dropping a path it cannot classify. */
export function impactSeeds(changes: TreeChange[], sides: Sides): ImpactSeeds {
	const result: ImpactSeeds = { changed: [], seeds: [], direct: new Set(), expansions: [] };
	for (const change of changes) {
		const side = change.status === 'removed' ? sides.base : sides.head;
		const { classification: pathClass } = classifyPath(change.path, side.config);
		const unit =
			registryUnit(change.path) ?? owner(change.path, side) ?? owner(change.path, sides.base);
		const classification = pathClass === 'other' && unit ? 'source' : pathClass;
		result.changed.push({ ...change, classification, ...(unit ? { unit } : {}) });
		if (unit) result.direct.add(unit);
		if (classification !== 'ignored') addSelection(result, change, classification, sides);
	}
	return result;
}

function addSelection(
	result: ImpactSeeds,
	change: TreeChange,
	classification: FileClass,
	sides: Sides
): void {
	const { path, status } = change;
	result.seeds.push(...seedsFor(path, sides));
	const tests = status === 'modified' ? changedCheckTests(path, sides) : undefined;
	if (tests) {
		result.seeds.push(...tests);
		return;
	}
	const importers =
		path === unitsConfigFile && status === 'modified' ? referenceOnlySources(sides) : undefined;
	if (importers) {
		for (const importer of importers) {
			result.seeds.push(`file:${importer}`);
			const consumer = owner(importer, sides.head) ?? owner(importer, sides.base);
			if (consumer) result.direct.add(consumer);
		}
		return;
	}
	const reason = expansionReason(classification);
	if (reason) result.expansions.push({ node: `file:${path}`, reason, detail: path });
}

/** Per-file recipes affect their registered tests. All shared settings keep global scope. */
function changedCheckTests(path: string, { base, head }: Sides): string[] | undefined {
	if (path !== verifyConfigFile) return undefined;
	const before = checkRecipes(base.verificationConfig);
	const after = checkRecipes(head.verificationConfig);
	if (!before || !after || !isDeepStrictEqual(before.shared, after.shared)) return undefined;
	const paths = new Set([...before.recipes.keys(), ...after.recipes.keys()]);
	const tests = [...paths]
		.filter((path) => !isDeepStrictEqual(before.recipes.get(path), after.recipes.get(path)))
		.map((path) => `file:${path}`);
	const registered = new Set(
		[...base.graph.nodes, ...head.graph.nodes]
			.filter(({ kind }) => kind === 'test')
			.map(({ id }) => id)
	);
	return tests.every((test) => registered.has(test)) ? tests : undefined;
}

function checkRecipes(content: string | undefined) {
	if (!content) return undefined;
	try {
		const { checks, ...shared } = verifyConfigSchema.parse(JSON.parse(content));
		const recipes = new Map(
			checks.map(({ path, command, timeoutMs, fullOnly }) => [
				path,
				{ command, timeoutMs, fullOnly }
			])
		);
		return recipes.size === checks.length
			? { recipes, shared: { ...shared, profiles: {} } }
			: undefined;
	} catch {
		return undefined;
	}
}

/** Only bindings have a bounded impact: their importers are seeds in both dependency graphs. */
function referenceOnlySources({ base, head }: Sides): string[] | undefined {
	const { references: oldReferences, ...baseConfig } = base.config;
	const { references: newReferences, ...headConfig } = head.config;
	if (!isDeepStrictEqual(baseConfig, headConfig)) return undefined;
	const before = referencesBySource(oldReferences);
	const after = referencesBySource(newReferences);
	return [...new Set([...before.keys(), ...after.keys()])].filter(
		(path) => !isDeepStrictEqual(before.get(path), after.get(path))
	);
}

function referencesBySource(references: ImpactSide['config']['references']) {
	const sources = new Map<string, typeof references>();
	for (const reference of references) {
		let entries = sources.get(reference.from);
		if (!entries) sources.set(reference.from, (entries = []));
		entries.push(reference);
	}
	return sources;
}

function expansionReason(classification: string): UncertainNode['reason'] | undefined {
	if (classification === 'global') return 'global-change';
	return classification === 'other' ? 'unclassified-change' : undefined;
}

function registryUnit(path: string): string | undefined {
	const prefix = `${unitsDirectory}/`;
	return path.startsWith(prefix) && path.endsWith('.json')
		? path.slice(prefix.length, -5)
		: undefined;
}

function owner(path: string, side: ImpactSide): string | undefined {
	return side.manifests.find((unit) => unit.status === 'active' && unit.owns.source.includes(path))
		?.id;
}

/** A changed manifest seeds its unit and the unit's files, so the unit's own tests rerun. */
function seedsFor(path: string, sides: Sides): string[] {
	const unit = registryUnit(path);
	if (unit) {
		const owned = [sides.base, sides.head].flatMap(
			(side) => side.manifests.find((manifest) => manifest.id === unit)?.owns.source ?? []
		);
		return [`unit:${unit}`, ...owned.map((file) => `file:${file}`)];
	}
	const prefix = `${scenariosDirectory}/`;
	if (path.startsWith(prefix) && path.endsWith('.json')) {
		return [`scenario:${path.slice(prefix.length, -5)}`];
	}
	return [`file:${path}`];
}
