// @harness-uid u_3nyu2urmhi
import {
	existsSync,
	lstatSync,
	mkdirSync,
	readFileSync,
	readdirSync,
	realpathSync,
	renameSync,
	unlinkSync,
	writeFileSync
} from 'node:fs';
import { join } from 'node:path';
import { componentCatalog, inventory, type ComponentChange } from '../packages/engine/src/lib/development-tooling/design';
import { ExpectedCliError } from '../src/core/errors';

const file = 'designs/components.json';
const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
export function componentRules(root: string) {
	const path = join(root, file);
	return existsSync(path) ? read(path) : { version: 1, changes: [] };
}
export function designCatalog(root: string) {
	const reports = join(root, 'packages/reports/src');
	const dir = existsSync(join(reports, 'components'))
		? join(reports, 'components')
		: join(root, 'src/components');
	if (!existsSync(dir)) throw Error('Missing shared components directory');
	const items = inventory(dir, { $reports: reports, $shared: dir });
	const rules = componentRules(root);
	return { items, rules, catalog: componentCatalog(items, rules) };
}
function pages(root: string, names: string[]) {
	const cache = join(root, '.cache/harness/rbscd6');
	const folder = join(cache, 'pages');
	const candidates = [
		['Plans', cache],
		...(existsSync(folder) ? readdirSync(folder).map((key) => [key, join(folder, key)]) : [])
	];
	return candidates.flatMap(([page, dir]) => {
		const path = join(dir!, 'recipe.json');
		if (!existsSync(path)) return [];
		const recipe = read(path);
		if (recipe.kind === 'hub' || !names.some((key) => Object.hasOwn(recipe.catalog, key)))
			return [];
		return [page!];
	});
}
function save(root: string, rules: unknown, prior: unknown) {
	const path = join(root, file),
		dir = join(root, 'designs');
	mkdirSync(dir, { recursive: true });
	if (realpathSync(dir) !== dir || lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink())
		throw Error('Use a local design catalog');
	const temp = path + '.lock';
	writeFileSync(temp, JSON.stringify(rules, null, 2) + '\n', { flag: 'wx' });
	try {
		if (JSON.stringify(componentRules(root)) !== JSON.stringify(prior))
			throw Error('Catalog changed. Preview again.');
		renameSync(temp, path);
	} catch (error) {
		unlinkSync(temp);
		throw error;
	}
}
export function componentCommand(
	path: string,
	change?: ComponentChange,
	options: { apply?: boolean; json?: boolean } = {},
	filter?: string
) {
	try {
		const root = realpathSync(path);
		const { items, rules, catalog } = designCatalog(root);
		if (!change) {
			const match = filter?.toLowerCase() ?? '';
			const results = catalog.items.filter((item) =>
				[item.name, ...item.aliases].some((id) => id.toLowerCase().includes(match))
			);
			console.log(
				options.json
					? JSON.stringify(results)
					: results
							.map(
								(item) =>
									item.name +
									'  ' +
									item.source +
									(item.aliases.length ? '  formerly ' + item.aliases.join(', ') : '')
							)
							.join('\n')
			);
			return;
		}
		const source = catalog.find(change.from);
		const updated = componentCatalog(items, rules, change);
		const target = updated.find(change.to);
		const affected = pages(root, [target.name, ...target.aliases]);
		const result = {
			...change,
			applied: !!options.apply,
			file,
			source: source.source,
			survivor: target.source,
			designs: affected,
			unchangedImports: source.usedBy,
			next: 'Recompose affected designs, then plan, build and test each. Source files and live routes stay unchanged.'
		};
		if (options.apply) save(root, updated.rules, rules);
		console.log(
			options.json
				? JSON.stringify(result)
				: [
						(result.applied ? 'Saved ' : 'Preview ') +
							change.operation +
							' ' +
							change.from +
							' → ' +
							change.to,
						'Implementation  ' + target.source,
						'Cached designs  ' + (affected.join(', ') || 'none'),
						'Unchanged Svelte consumers  ' + (source.usedBy.join(', ') || 'none'),
						...(result.applied
							? [result.next]
							: ['Check semantics, states and events. Repeat with --apply to save ' + file + '.'])
					].join('\n')
		);
	} catch (error) {
		throw new ExpectedCliError(
			error instanceof Error ? error.message : 'Invalid component operation'
		);
	}
}
