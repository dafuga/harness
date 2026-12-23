import type { ComponentChange } from './components.types';
export type { ComponentChange } from './components.types';
// Design identities are independent of filenames. Replay against the current inventory, never compiled JS.
import { z } from 'zod';
import type { Candidate } from './contracts';

const name = z.string().regex(/^[A-Z][A-Za-z0-9_]*$/);
export const change = z.strictObject({
	operation: z.enum(['rename', 'merge']),
	from: name,
	to: name
});
const schema = z.strictObject({ version: z.literal(1), changes: z.array(change) });

// Keep unrelated catalog edits from invalidating a page. Follow chains in reverse.
export function componentSnapshot(raw: unknown, catalog: object) {
	const { changes } = schema.parse(raw);
	const names = new Set(Object.keys(catalog));
	const used = changes.reverse().filter(({ from, to }) => {
		if (!names.has(from) && !names.has(to)) return false;
		names.add(from);
		names.add(to);
		return true;
	});
	return used.length ? used.reverse() : undefined;
}
export function componentCatalog(items: Candidate[], raw: unknown, next?: ComponentChange) {
	const rules = schema.parse(raw);
	const entries = items.map((item) => ({ ...item, aliases: [] as string[] }));
	function find(key: string) {
		const matches = entries.filter((item) => item.name === key);
		if (matches.length !== 1)
			throw Error(
				matches.length ? 'Ambiguous component ' + key : 'Unknown or retired component ' + key
			);
		return matches[0]!;
	}
	const identity = (key: string) => key.replaceAll('_', '').toLowerCase();
	function apply({ operation, from, to }: ComponentChange) {
		const source = find(from);
		if (from === to) throw Error('Choose two different components');
		if (operation === 'rename') {
			if (
				entries.some((item) =>
					[item.name, ...item.aliases].some((key) => identity(key) === identity(to))
				)
			)
				throw Error('Name already in use or retired: ' + to);
			source.aliases.push(from);
			source.name = to;
			return;
		}
		const target = find(to);
		checkMerge(source, target);
		target.aliases.push(from, ...source.aliases);
		entries.splice(entries.indexOf(source), 1);
	}
	if (next) rules.changes.push(change.parse(next));
	for (const rule of rules.changes) apply(rule);
	return { items: entries, rules, find };
}

function checkMerge(source: Candidate, target: Candidate) {
	const to = target.name;
	if (source.unsupported || target.unsupported || !source.types || !target.types)
		throw Error('Review both component contracts before merging');
	checkBindings(source, target);
	for (const key of target.required ?? [])
		if (!source.required?.includes(key)) throw Error('New required input ' + key + ' on ' + to);
}
function checkBindings(source: Candidate, target: Candidate) {
	const to = target.name;
	for (const kind of ['props', 'slots'] as const) {
		for (const key of source[kind] ?? []) {
			if (
				!target[kind]?.includes(key) ||
				!source.types?.[key] ||
				target.types?.[key] !== source.types?.[key] ||
				(!source.required?.includes(key) && target.required?.includes(key))
			)
				throw Error('Incompatible ' + kind + ' binding ' + key + ' on ' + to);
		}
	}
}
