// @harness-uid u_kw7hf3onif
import { posix } from 'node:path';
import { z } from 'zod';
import type { RegistryEntry, RegistryRow } from './componentRegistry.types';

/** The package a file belongs to, from the repository root; `.` for the root package. */
export const packageOf = (target: string) => /^(packages\/[^/]+)\//.exec(target)?.[1] ?? '.';

const stem = (target: string) => posix.basename(target).replace(/\.[^.]+$/, '');

/** Pure: what names a component across the project: its package and file name, in lower case. */
export const componentKey = (target: string) =>
	`${packageOf(target)}:${stem(target).toLowerCase()}`;

/** Pure: the ref that holds a component while it is PLANNED, under the list's ref folder. */
export function registryRef(refs: string, target: string) {
	const root = packageOf(target);
	const folder = root === '.' ? 'root' : root.replace(/\//g, '-');
	return `${refs}/${folder}/${stem(target).toLowerCase()}`;
}

/** Pure: the row of the component a file is, by its key or by an alias within its package. */
export function findRow<Row extends RegistryEntry>(rows: Row[], target: string): Row | undefined {
	const key = componentKey(target);
	const name = stem(target).toLowerCase();
	const alias = (row: Row) =>
		packageOf(row.target) === packageOf(target) &&
		(row.aliases ?? []).some((other) => other.toLowerCase() === name);
	return rows.find((row) => componentKey(row.target) === key) ?? rows.find(alias);
}

/** One entry of the list, as the file and a ref's commit both hold it. */
export const registryEntry = z.object({
	component: z.string().min(1),
	target: z.string().min(1),
	files: z.array(z.string()),
	owner: z.string().min(1),
	status: z.enum(['EXISTING', 'PLANNED', 'FAIL']),
	branch: z.string().optional(),
	commit: z.string().optional(),
	receipt: z.string().optional(),
	at: z.string(),
	aliases: z.array(z.string()).optional(),
	evidence: z.string().optional(),
	note: z.string().optional()
});
const listFile = z.object({ schemaVersion: z.literal(1), components: z.array(registryEntry) });

const byComponent = (left: RegistryEntry, right: RegistryEntry) =>
	left.component.localeCompare(right.component) || left.target.localeCompare(right.target);

/** Pure: the entries of the shared branch's file, sorted; a branch without the file has none. */
export function parseRegistryFile(text: string | undefined): RegistryEntry[] {
	if (text === undefined) return [];
	return listFile.parse(JSON.parse(text)).components.sort(byComponent);
}

/** Pure: the file's text for these entries: sorted, one key order, a final newline. */
export function registryFileText(entries: RegistryEntry[]): string {
	const components = entries.map((row) => registryEntry.parse(row)).sort(byComponent);
	return JSON.stringify({ schemaVersion: 1, components }, null, '\t') + '\n';
}

/** Pure: the entries with this one in the place of the same component; its aliases are kept. */
export function upsertEntry(entries: RegistryEntry[], entry: RegistryEntry): RegistryEntry[] {
	const key = componentKey(entry.target);
	const old = entries.find((row) => componentKey(row.target) === key);
	const kept = old?.aliases && !entry.aliases ? { ...entry, aliases: old.aliases } : entry;
	return [...entries.filter((row) => row !== old), kept].sort(byComponent);
}

/** An existing component in the file outranks a ref, a ref the shared branch's bare tree. */
function rank(row: RegistryRow) {
	if (row.from === 'file' && row.status === 'EXISTING') return 3;
	return row.from === 'ref' ? 2 : 1;
}

/**
 * Pure: one view of the list, every component once: the file's entries, the refs of the planned
 * ones, and the components found only in a shared branch's tree.
 */
export function mergeRegistry(
	entries: RegistryEntry[],
	refs: RegistryRow[],
	tree: RegistryRow[] = []
): RegistryRow[] {
	const rows = [...entries.map((row) => ({ ...row, from: 'file' as const })), ...refs, ...tree];
	const best = new Map<string, RegistryRow>();
	for (const row of rows) {
		const held = best.get(componentKey(row.target));
		if (!held || rank(row) > rank(held)) best.set(componentKey(row.target), row);
	}
	return [...best.values()].sort(byComponent);
}
