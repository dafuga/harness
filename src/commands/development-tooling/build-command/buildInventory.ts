// @harness-uid u_kw7hf3onif
import { basename } from 'node:path';
import { CommitTreeAdapter } from '../../../adapters/git-source-history/CommitTreeAdapter';
import { ExpectedCliError } from '../../../core/errors';
import { unitsDirectory } from '../../../core/development-tooling/unitsConfig';
import type { ComponentManifest } from '../../../core/development-tooling/unitTypes';
import { UnitRegistryRepository } from '../../../repositories/verification-evidence/UnitRegistryRepository';
import type { BuildKind } from './buildStages.types';

function normalized(name: string) {
	return name.toLowerCase().replace(/[\s_-]+/g, '');
}

function matchesName(unit: ComponentManifest, name: string) {
	const source = basename(unit.owns.source[0] ?? '', '.svelte');
	const names = [unit.title, source, ...unit.owns.symbols];
	return names.some((candidate) => normalized(candidate) === normalized(name));
}

function matchingUnit(units: ComponentManifest[], kind: BuildKind, name: string) {
	const eligible = units.filter(
		(unit) =>
			unit.kind === kind ||
			(kind === 'page' &&
				unit.kind === 'component' &&
				unit.owns.source.some((path) => /(?:Page|Screen)\.svelte$/.test(path)))
	);
	const exact = eligible.find((unit) => unit.id === name);
	if (exact) return exact;
	const matches = eligible.filter((unit) => matchesName(unit, name));
	if (matches.length > 1)
		throw new ExpectedCliError(
			`Ambiguous ${kind} name. Use one of: ${matches.map((unit) => unit.id).join(', ')}.`
		);
	return matches[0];
}

function componentRecord(unit: ComponentManifest) {
	return {
		id: unit.id,
		title: unit.title,
		source: unit.owns.source[0],
		responsibility: unit.responsibility,
		contract: `${unitsDirectory}/${unit.id}.json`
	};
}

/** Read source paths, contract identities and design blobs from the same immutable revision. */
export async function buildInventory(
	kind: BuildKind,
	name: string,
	root = process.cwd(),
	revision = 'HEAD'
) {
	const tree = await CommitTreeAdapter.open(root, revision);
	const catalog = await new UnitRegistryRepository(root).read(tree);
	if (catalog.errors.length)
		throw new ExpectedCliError(`Cannot inventory this registry: ${catalog.errors[0]}`);
	const active = catalog.manifests.filter((unit) => unit.status === 'active');
	const target = matchingUnit(active, kind, name);
	const entries = await tree.list();
	const specification =
		kind === 'feature'
			? entries.filter(
					({ path }) =>
						/^specification\/features\/[^/]+\/[^/]+\.md$/.test(path) &&
						normalized(basename(path, '.md')) === normalized(name)
				)
			: [];
	if (specification.length > 1)
		throw new ExpectedCliError('Feature has multiple matching specifications.');
	return {
		baseCommit: tree.revision,
		operation: target || specification.length ? 'change' : 'create',
		target: target ? componentRecord(target) : null,
		specification: specification[0] ?? null,
		components: active
			.filter(
				(unit) =>
					unit.kind === 'component' &&
					unit.catalog?.visibility !== 'internal' &&
					unit.owns.source.some(
						(path) => /(?:^|\/)components\//.test(path) && !/(?:^|\/)routes\//.test(path)
					)
			)
			.map(componentRecord),
		canvases: entries.filter(({ path }) => /^designs\/[^/]+\/canvas\.json$/.test(path))
	};
}
