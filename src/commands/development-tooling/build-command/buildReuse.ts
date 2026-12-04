// @harness-uid u_kw7hf3onif
import { posix } from 'node:path';
import type { ReuseCandidate, ReuseUnit } from './buildReuse.types';

/** The shared kit every screen reuses before it writes a primitive's markup (AGENTS.md, Reuse first). */
export const sharedKit = [
	...['Card', 'Pill', 'Notice', 'EmptyState', 'DataTable', 'DetailList', 'CodeLine'],
	...['Select', 'SegmentedChoice', 'Status', 'ComparePanes', 'Modal', 'BrandMark']
];

/** Shared primitives of the part's own package a brief names besides the kit; the rest stand in the file. */
export const reuseBriefLimit = 12;

/** Characters the named components of a brief may take; the package's own give way first. */
export const reuseBriefBudget = 5_000;

const packageRoot = (target: string) => /^(packages\/[^/]+)\//.exec(target)?.[1] ?? '.';

/** Pure: the aliases a package's svelte.config.js declares, read from its text and never run. */
export function configAliases(config: string): Record<string, string> {
	const block = /alias\s*:\s*\{([^}]*)\}/.exec(config)?.[1] ?? '';
	const entries = block.matchAll(/['"]?([$\w@/-]+)['"]?\s*:\s*['"]([^'"]+)['"]/g);
	return Object.fromEntries([...entries].map(([, name, path]) => [name, path]));
}

/**
 * Pure: how the target's package imports a component: the alias specifier, an empty text for a
 * component of the package itself (imported by relative path), undefined when it cannot.
 */
export function reuseImport(
	target: string,
	source: string,
	aliases: Record<string, string>
): string | undefined {
	const root = packageRoot(target);
	if (source.startsWith(root === '.' ? 'src/' : root + '/src/')) return '';
	const folders = Object.entries(aliases)
		.map(([name, path]) => [name, posix.normalize(posix.join(root, path))])
		.sort((left, right) => right[1].length - left[1].length);
	const alias = folders.find(([, folder]) => source.startsWith(folder + '/'));
	return alias ? alias[0] + source.slice(alias[1].length) : undefined;
}

/** Pure: the specifier a file writes to import a unit: its alias, or the relative path from that file. */
export function reuseSpecifier(unit: ReuseUnit, from: string): string {
	if (unit.import) return unit.import;
	const path = posix.relative(posix.dirname(from), unit.source);
	return path.startsWith('.') ? path : './' + path;
}

/** Pure: the destructured names, without their types, or the whole declaration when it has none. */
function propNames(declared: string) {
	if (!declared.startsWith('{')) return declared;
	let depth = 0;
	for (const [index, letter] of [...declared].entries()) {
		if (letter === '{') depth++;
		if (letter === '}' && --depth === 0) return declared.slice(0, index + 1);
	}
	return declared;
}

/** Pure: the props a component reads and their defaults, on one line; empty when it reads none. */
export function propsLine(source: string | undefined): string {
	const declared = /let\s+([\s\S]*?)=\s*\$props\(\)/.exec(source ?? '')?.[1];
	const line = propNames((declared ?? '').replace(/\s+/g, ' ').trim());
	return line.length > 110 ? line.slice(0, 110) + ' …' : line;
}

const purpose = (text = '') => {
	const first = text
		.split(/(?<=\.)\s/)[0]
		.replace(/\s+/g, ' ')
		.trim();
	return first.length > 100 ? first.slice(0, 100) + ' …' : first;
};

/**
 * Pure: every registered component the target's package can import, the shared kit first in its
 * documented order. `skip` holds the build's own part files: a part is told of those as the parts
 * it composes. `read` gives a component's source, for its props.
 */
export function reuseUnits(
	target: string,
	components: ReuseCandidate[],
	options: {
		aliases: Record<string, string>;
		skip?: string[];
		read: (path: string) => string | undefined;
	}
): ReuseUnit[] {
	const skip = new Set([target, ...(options.skip ?? [])]);
	const units = components.flatMap((component): ReuseUnit[] => {
		const { source } = component;
		if (skip.has(source) || !source.endsWith('.svelte') || source.includes('/atoms/')) return [];
		const specifier = reuseImport(target, source, options.aliases);
		if (specifier === undefined) return [];
		const name = posix.basename(source, '.svelte');
		const kit = sharedKit.includes(name);
		const props = propsLine(options.read(source));
		return [
			{ name, import: specifier, source, kit, purpose: purpose(component.responsibility), props }
		];
	});
	const order = (unit: ReuseUnit) => (unit.kit ? sharedKit.indexOf(unit.name) : sharedKit.length);
	return units.sort(
		(left, right) => order(left) - order(right) || left.source.localeCompare(right.source)
	);
}

/**
 * Pure: the units a brief names when its plan carries no marks: the kit, then the first few
 * shared primitives of the target's own package, for as long as their lines fit the budget, so
 * a brief does not grow with every component an earlier build adds. Feature components and
 * what does not fit stand only in the committed list.
 */
export function briefReuse(target: string, units: ReuseUnit[]): ReuseUnit[] {
	const own = packageRoot(target) + '/';
	const local = units.filter(
		(unit) =>
			!unit.kit && unit.source.startsWith(own) && unit.source.includes('/shared-primitives/')
	);
	const named = [...units.filter((unit) => unit.kit), ...local.slice(0, reuseBriefLimit)];
	let left = reuseBriefBudget;
	return named.filter((unit) => (left -= reuseLine(unit, target).length + 1) >= 0);
}

/** Pure: one reusable component as the file `from` imports it, for a brief or the committed list. */
export const reuseLine = (unit: ReuseUnit, from: string): string =>
	`- ${unit.name}: import ${unit.name} from '${reuseSpecifier(unit, from)}';` +
	(unit.purpose ? ` ${unit.purpose}` : '') +
	(unit.props ? ` Props: ${unit.props}` : ' Takes no props.');

/** Pure: where a plan's list of importable components is committed, beside its rows. */
export const reuseFilePath = (folder: string): string => `${folder}/reuse.md`;

/** Pure: the committed list: every component the target's package can import, kit first. */
export const reuseFile = (target: string, units: ReuseUnit[]): string =>
	[
		`# Components ${packageRoot(target)} can import`,
		'',
		`Import one of these instead of drawing the same thing again. Shared kit first. A relative path is written as ${target} imports it: write it from your own file.`,
		'',
		...units.map((unit) => reuseLine(unit, target)),
		''
	].join('\n');
