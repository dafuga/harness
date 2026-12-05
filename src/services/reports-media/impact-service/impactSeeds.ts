// @harness-uid u_5xyk6edmo2
import type { SeededChange, Sides } from './impactSeeds.types';
import type { ImpactSeeds } from '../../../utils/reports-media/impactSeeds';
import type { ImpactSide } from '../../../core/development-tooling/impactTypes';
import type { UncertainNode } from '../../../core/development-tooling/sourceTypes';
import { scenariosDirectory, unitsDirectory } from '../../../core/development-tooling/unitsConfig';
import { classifyPath } from '../../../utils/accounts-access/classify-path/classifyPath';
import type { TreeChange } from '../../../utils/reports-media/treeChanges';

/** Turns changed paths into kernel seeds, never dropping a path it cannot classify. */
export function impactSeeds(
	changes: TreeChange[],
	sides: Sides,
	checkedElsewhere?: (path: string) => boolean
): ImpactSeeds {
	const result: ImpactSeeds = { changed: [], seeds: [], direct: new Set(), expansions: [] };
	for (const change of changes) {
		const side = change.status === 'removed' ? sides.base : sides.head;
		const { classification } = classifyPath(change.path, side.config);
		const unit =
			registryUnit(change.path) ?? owner(change.path, side) ?? owner(change.path, sides.base);
		result.changed.push({ ...change, classification, ...(unit ? { unit } : {}) });
		if (unit) result.direct.add(unit);
		if (classification !== 'ignored') {
			seed(result, { path: change.path, classification, sides }, checkedElsewhere);
		}
	}
	return result;
}

function seed(
	result: ImpactSeeds,
	{ path, classification, sides }: SeededChange,
	checkedElsewhere?: (path: string) => boolean
): void {
	const elsewhere = checkedElsewhere?.(path) ?? false;
	// A seed also reselects every uncertain test, so such a file seeds only if the graph uses it.
	if (elsewhere && !referenced(path, sides)) return;
	result.seeds.push(...seedsFor(path, sides));
	const reason = elsewhere ? undefined : expansionReason(classification);
	if (reason) result.expansions.push({ node: `file:${path}`, reason, detail: path });
}

function expansionReason(classification: string): UncertainNode['reason'] | undefined {
	if (classification === 'global') return 'global-change';
	return classification === 'other' ? 'unclassified-change' : undefined;
}

/** Whether something uses the file; a unit listing it as its own, or its own needs, is not use. */
function referenced(path: string, sides: Sides): boolean {
	return [sides.base, sides.head].some((side) =>
		side.graph.edges.some((edge) => edge.to === `file:${path}` && edge.via !== 'owns')
	);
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
