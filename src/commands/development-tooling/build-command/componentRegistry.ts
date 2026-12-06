// @harness-uid u_kw7hf3onif
import { posix } from 'node:path';
import { z } from 'zod';
import type { RegistryEntry, RegistryRow } from './componentRegistry.types';

/** The package a file belongs to, from the repository root; `.` for the root package. */
export const packageOf = (target: string) => /^(packages\/[^/]+)\//.exec(target)?.[1] ?? '.';

const stem = (target: string) => posix.basename(target).replace(/\.[^.]+$/, '');
const baseName = (name: string) =>
	posix.basename(name).replace(/\.(svelte|ts|tsx|js|jsx|mjs|cjs|css)$/i, '');

/** Pure: strip separators and case so component names compare across casing and punctuation. */
export const normalizeName = (name: string) =>
	baseName(name)
		.replace(/[^a-z0-9]/gi, '')
		.toLowerCase();

/** Pure: singularize common English component plurals after normalization. */
export function singularName(name: string): string {
	const norm = normalizeName(name);
	if (!norm) return '';
	if (norm.endsWith('ies') && norm.length > 4) return norm.slice(0, -3) + 'y';
	if (/(ss|sh|ch|x|z|us)es$/.test(norm)) return norm.slice(0, -2);
	if (norm.endsWith('s') && !/(ss|us|is)$/.test(norm) && norm.length > 2) return norm.slice(0, -1);
	return norm;
}

/** Pure: what names a component across the project: its package and file name, in lower case. */
export const componentKey = (target: string) =>
	`${packageOf(target)}:${stem(target).toLowerCase()}`;

/** Pure: the ref that holds a component while it is PLANNED, under the list's ref folder. */
export function registryRef(refs: string, target: string) {
	const root = packageOf(target);
	const folder = root === '.' ? 'root' : root.replace(/\//g, '-');
	return `${refs}/${folder}/${stem(target).toLowerCase()}`;
}

/** Pure: the row of the component a file is, keeping canonical names ahead of aliases. */
export function findRow<Row extends RegistryEntry>(rows: Row[], target: string): Row | undefined {
	const pkg = packageOf(target);
	const raw = baseName(target).toLowerCase();
	const norm = normalizeName(target);
	if (!norm) return undefined;
	const singular = singularName(norm);
	const samePkg = rows.filter((row) => packageOf(row.target) === pkg);
	const key = componentKey(target);
	const aliases = (row: Row) => row.aliases ?? [];
	const tiers: Array<(row: Row) => boolean> = [
		(row) => componentKey(row.target) === key,
		(row) => normalizeName(row.target) === norm,
		(row) => singularName(row.target) === singular,
		(row) => aliases(row).some((other) => baseName(other).toLowerCase() === raw),
		(row) => aliases(row).some((other) => normalizeName(other) === norm),
		(row) => aliases(row).some((other) => singularName(other) === singular)
	];
	for (const match of tiers) {
		const hit = samePkg.find(match);
		if (hit) return hit;
	}
	return undefined;
}

const wrapperName = /(?:^|[^A-Za-z]|[a-z])(?:[Ff]rame|[Ss]hell|[Ss]urface|[Ww]rapper)(?=$|[^a-z])/;

/** Pure: the row in `target`'s package matching `crop`, excluding `skipKeys` and preferring EXISTING non-wrappers. */
export function findCropRow<Row extends RegistryEntry>(
	rows: Row[],
	target: string,
	crop: string,
	skipKeys: Set<string> = new Set()
): Row | undefined {
	if (!crop) return undefined;
	const pkg = packageOf(target);
	const matches = rows.filter(
		(row) =>
			packageOf(row.target) === pkg && row.crop === crop && !skipKeys.has(componentKey(row.target))
	);
	const statusRank = { EXISTING: 4, PLANNED: 2, FAIL: 0 };
	const score = (row: Row) => statusRank[row.status] + (wrapperName.test(row.component) ? 0 : 1);
	return matches.sort((a, b) => score(b) - score(a))[0];
}

/** Pure: existing aliases plus unique additions (deduplicated by normalized name). */
export function mergeAliases(existing: string[] | undefined, added: string[]): string[] {
	const out = [...(existing ?? [])];
	const seen = new Set(out.map(normalizeName));
	for (const name of added) {
		const norm = normalizeName(name);
		if (norm && !seen.has(norm)) {
			seen.add(norm);
			out.push(name);
		}
	}
	return out;
}

/** Pure: join distinct registry notes without duplicating entries. */
export function mergeNotes(existing?: string, added?: string): string | undefined {
	const parts = [existing, added].flatMap((s) => (s ? s.split('; ') : [])).filter(Boolean);
	const unique = [...new Set(parts)];
	return unique.length ? unique.join('; ') : undefined;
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
	note: z.string().optional(),
	crop: z.string().optional()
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

/** Pure: the entries with this one in the place of the same component; its aliases, crop and note are kept. */
export function upsertEntry(entries: RegistryEntry[], entry: RegistryEntry): RegistryEntry[] {
	const key = componentKey(entry.target);
	const old = entries.find((row) => componentKey(row.target) === key);
	const aliases = mergeAliases(old?.aliases, entry.aliases ?? []);
	const crop = entry.crop ?? old?.crop;
	const note = mergeNotes(old?.note, entry.note);
	const kept: RegistryEntry = {
		...entry,
		...(aliases.length ? { aliases } : {}),
		...(crop ? { crop } : {}),
		...(note ? { note } : {})
	};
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
