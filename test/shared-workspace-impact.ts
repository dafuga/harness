import type { ImpactSide } from '../src/core/development-tooling/impactTypes';
import type { SourceIndex } from '../src/services/development-tooling/source-index-service/SourceIndexService';
import { SourceGraphService } from '../src/services/SourceGraphService';
import type { LoadedUnits } from '../src/workflows/development-tooling/load-units/loadUnits';

/** One tree as the impact analysis reads it, with the registry as it is stored. */
export function workspaceImpactSide(loaded: LoadedUnits, index: SourceIndex): ImpactSide {
	return {
		revision: 'working-tree',
		config: loaded.config,
		entries: [...index.files.values()].map(({ path, hash }) => ({ path, hash })),
		manifests: loaded.stored,
		scenarios: loaded.scenarios,
		graph: new SourceGraphService().build(index, loaded.stored, loaded.scenarios)
	};
}

export function expectedVisual(unit: LoadedUnits['stored'][number]) {
	if (unit.status !== 'active') return false;
	if (unit.composition?.level === 'atom' && unit.catalog?.visibility === 'internal') return false;
	if (['component', 'shell'].includes(unit.kind))
		return [unit.runtime.entry, ...unit.owns.source].some((path) => path.endsWith('.svelte'));
	const sources = unit.owns.source;
	if (unit.kind === 'layout')
		return (
			unit.catalog?.visibility !== 'internal' && sources.some((path) => path.endsWith('.svelte'))
		);
	return expectedPage(unit);
}

function expectedPage(unit: LoadedUnits['stored'][number]) {
	const sources = unit.owns.source;
	const alias = sources.some(
		(path) =>
			path.startsWith('packages/reports/src/routes/harness/') &&
			(path.endsWith('/[entity]/details/+page.svelte') || /\/shells(?:\/|$)/.test(path))
	);
	return (
		!alias &&
		unit.catalog?.visibility !== 'internal' &&
		sources.some((path) => path.endsWith('/+page.svelte'))
	);
}
