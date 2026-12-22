import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
	designPath,
	workspaceFiles,
	workspaceInventory
} from '../explorer/readPartContractAndMedia';

type UiPart = Parameters<typeof workspaceInventory>[0][number];
type Spec = Parameters<typeof workspaceInventory>[1][number];

type Named = { name: string }[];

/** Sorts the three catalog lists by name, in place. */
export function byName<T extends { pages: Named; components: Named; factories: Named }>(
	parts: T
): T {
	for (const list of [parts.pages, parts.components, parts.factories])
		list.sort((a, b) => a.name.localeCompare(b.name));
	return parts;
}

/**
 * The source files behind the shared design list, or null when this checkout has none: its pages,
 * the shared components, and the desktop components that also import built parts.
 */
export function designSources(root: string, list: (dir: string) => string[]) {
	if (!existsSync(join(root, designPath))) return null;
	const reports = join(root, 'packages/reports/src/components');
	return {
		pages: workspaceFiles(root),
		shared: [
			...list(join(reports, 'projects-sessions/hub-home')),
			...list(join(reports, 'shared-primitives'))
		],
		desktop: list(join(root, 'packages/desktop/src/components'))
	};
}

/**
 * @pure Names of parts the app still reaches: imported by a file that is not one of `old`,
 * directly or through other old parts that are reached themselves.
 */
export function partsInUse(
	old: ReadonlySet<string>,
	usedBy: ReadonlyMap<string, readonly string[]>
): Set<string> {
	const inUse = new Set<string>();
	let grew = true;
	while (grew) {
		grew = false;
		for (const name of old) {
			if (inUse.has(name)) continue;
			const consumers = usedBy.get(name) ?? [];
			if (!consumers.some((c) => !old.has(c) || inUse.has(c))) continue;
			inUse.add(name);
			grew = true;
		}
	}
	return inUse;
}

/**
 * The catalog by the shared design list: its pages and components, every factory design, and the
 * older built parts only while the app still imports them. A gallery lists the design list alone.
 */
export function catalogParts(
	root: string,
	found: { pages: UiPart[]; components: UiPart[]; old: UiPart[] },
	specs: Spec[],
	usedBy: ReadonlyMap<string, readonly string[]>,
	gallery = false
) {
	const design = JSON.parse(readFileSync(join(root, designPath), 'utf8'));
	const shared = workspaceInventory(found.components, specs, design);
	if (gallery) return { pages: found.pages, ...shared };
	// Source names, so an old page listed under a design name is not counted twice.
	const listed = new Set([
		...found.pages.map((page) => page.path.split('/').at(-1)!.replace('.svelte', '')),
		...shared.components.map((part) => part.name)
	]);
	const old = found.old.filter((part) => !listed.has(part.name));
	const inUse = partsInUse(new Set(old.map((part) => part.name)), usedBy);
	const kept = old.filter((part) => inUse.has(part.name));
	const named = new Map(shared.factories.map((factory) => [factory.name, factory]));
	const extra = shared.factories.filter((f) => !specs.some((spec) => spec.name === f.name));
	return {
		pages: [...found.pages, ...kept.filter((part) => part.kind === 'page')],
		components: [...shared.components, ...kept.filter((part) => part.kind === 'component')],
		factories: [...specs.map((spec) => named.get(spec.name) ?? spec), ...extra]
	};
}
