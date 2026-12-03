// @harness-uid u_kw7hf3onif
import { readFile } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';
import { z } from 'zod';
import { CommitTreeAdapter } from '../../../adapters/git-source-history/CommitTreeAdapter';
import { scenariosDirectory, unitsDirectory } from '../../../core/development-tooling/unitsConfig';
import type { ComponentManifest } from '../../../core/development-tooling/unitTypes';
import { UnitRegistryRepository } from '../../../repositories/verification-evidence/UnitRegistryRepository';
import { buildInventory } from './buildInventory';
import type { BuildKind } from './buildStages.types';
import type {
	ChangeContext,
	ContractSides,
	DesignSheet,
	ExistingUnit,
	SavedDesign,
	UnitRegistry
} from './planChange.types';

const lineage = z.object({
	change: z.string().optional(),
	previous: z
		.array(z.object({ revision: z.string(), approvalItem: z.string(), change: z.string() }))
		.optional()
});
const scenario = z.object({
	tests: z.array(z.object({ target: z.string(), cwd: z.string().optional() })).optional()
});
function sides(unit: ComponentManifest): ContractSides {
	const items = (list: ComponentManifest['contract']['inputs']) =>
		list.map(({ name, type, required, default: value }) => ({
			name,
			type,
			...(required === undefined ? {} : { required }),
			...(value === undefined ? {} : { default: value })
		}));
	const { inputs, outputs, errors } = unit.contract;
	return { inputs: items(inputs), outputs: items(outputs), errors: items(errors) };
}
/** Every unit reachable from the page through recorded dependencies, the page itself left out. */
function reachable(target: ComponentManifest | undefined, byId: Map<string, ComponentManifest>) {
	const seen = new Set<string>(),
		queue = [...(target?.dependencies ?? [])].map((d) => d.unit);
	for (let id = queue.shift(); id; id = queue.shift()) {
		if (seen.has(id) || id === target?.id) continue;
		seen.add(id);
		queue.push(...(byId.get(id)?.dependencies ?? []).map((d) => d.unit));
	}
	return seen;
}
/** The folder a package's units live under, so another package's library is not offered to this page. */
const packageOf = (source: string) => /^packages\/[^/]+\//.exec(source)?.[0] ?? '';
async function scenarioTests(tree: CommitTreeAdapter, files: Set<string>, unit: ComponentManifest) {
	const tests: string[] = [];
	for (const id of unit.scenarios) {
		const path = scenariosDirectory + '/' + id + '.json';
		if (!files.has(path)) continue;
		const saved = scenario.safeParse(JSON.parse(await tree.read(path)));
		for (const t of saved.data?.tests ?? []) tests.push(t.cwd ? join(t.cwd, t.target) : t.target);
	}
	return [...new Set(tests)].sort();
}
/** The library sheets whose drawing differs from the same sheet of the earlier design. */
async function changedSheets(root: string, previous: string | null, library: DesignSheet[]) {
	if (!previous) return [];
	const old = new Map(
		(await (await CommitTreeAdapter.open(root, previous)).list()).map((e) => [e.path, e.hash])
	);
	return library.filter((s) => old.has(s.path) && old.get(s.path) !== s.blob).map((s) => s.name);
}
const sourceOf = (unit: ComponentManifest) => unit.owns.source[0] ?? unit.runtime.entry;
async function readRegistry(
	root: string,
	inventory: Awaited<ReturnType<typeof buildInventory>>
): Promise<UnitRegistry> {
	const tree = await CommitTreeAdapter.open(root, inventory.baseCommit);
	const files = new Set((await tree.list()).map((e) => e.path));
	const registry = await new UnitRegistryRepository(root).read(tree);
	const active = registry.manifests.filter((u) => u.status === 'active');
	const byId = new Map(active.map((u) => [u.id, u]));
	const target = inventory.target ? byId.get(inventory.target.id) : undefined;
	const library = new Set(inventory.components.map((c) => c.id));
	return { tree, files, active, target, below: reachable(target, byId), library };
}
async function describe(registry: UnitRegistry, unit: ComponentManifest): Promise<ExistingUnit> {
	const { tree, files, active, target, below, library } = registry;
	const users = active.filter((u) => u.dependencies.some((d) => d.unit === unit.id));
	const elsewhere = users.some((u) => u.id !== target?.id && !below.has(u.id));
	const shared = library.has(unit.id) || elsewhere;
	const source = sourceOf(unit);
	return {
		id: unit.id,
		title: unit.title,
		names: [unit.title, basename(source, extname(source)), ...unit.owns.symbols],
		responsibility: unit.responsibility,
		source,
		contract: unitsDirectory + '/' + unit.id + '.json',
		tests: await scenarioTests(tree, files, unit),
		shared,
		owned: !shared && Boolean(target?.dependencies.some((d) => d.unit === unit.id)),
		users: await Promise.all(
			users.map(async (u) => ({
				unit: u.id,
				source: sourceOf(u),
				tests: await scenarioTests(tree, files, u)
			}))
		),
		sides: sides(unit)
	};
}
/** The units a part of this page may already be: what the page reaches, and its package's library. */
function offered({ active, target, below, library }: UnitRegistry) {
	const home = packageOf(target ? sourceOf(target) : '');
	const near = (u: ComponentManifest) =>
		below.has(u.id) || (library.has(u.id) && packageOf(sourceOf(u)) === home);
	return active.filter((u) => u.kind === 'component' && u.id !== target?.id && near(u));
}
function basisOf(saved: z.infer<typeof lineage>, target: ComponentManifest | undefined) {
	const previous = saved.previous?.[0];
	return {
		operation: 'change' as const,
		target: target?.id ?? null,
		previous: previous?.revision ?? null,
		change: saved.change ?? previous?.change ?? null
	};
}
/**
 * Reads what already exists for a page whose design changed: its unit, the units it is built from,
 * the library components of its package, their users and tests. Returns nothing for a page with no
 * earlier approved design and no registered unit, which is planned from scratch.
 */
export async function readChangeContext(
	root: string,
	name: string,
	kind: BuildKind,
	design: SavedDesign
): Promise<ChangeContext | undefined> {
	const saved = lineage.parse(JSON.parse(await readFile(join(root, design.manifest), 'utf8')));
	const inventory = await buildInventory(kind, name, root);
	if (!saved.previous?.length && inventory.operation !== 'change') return undefined;
	const registry = await readRegistry(root, inventory);
	const basis = basisOf(saved, registry.target);
	return {
		basis,
		target: registry.target ? await describe(registry, registry.target) : null,
		units: await Promise.all(offered(registry).map((unit) => describe(registry, unit))),
		changedSheets: await changedSheets(root, basis.previous, design.library)
	};
}
