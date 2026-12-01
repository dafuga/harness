// @harness-uid u_h2cj5iwl23
import { existsSync, readFileSync, statSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import type { Budget, DependencyContext, SourceFile } from './stepContext.types';
import { importTarget } from './stepImports';
import { exportedOutline } from './stepOutline';

const endings = ['', '.ts', '.svelte', '/index.ts'];
const imported = /^\s*import\s+(type\s+)?([^'"]*?)\s+from\s+['"]([^'"]+)['"]/gm;
const forwarded = /export\s*(?:type\s+)?\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/g;
const standard: Budget = { file: 7_000, total: 30_000, depth: 2 };

/** The imported files of `dependencyContext`, for a caller that does not report what was left out. */
export function dependencySources(
	cwd: string,
	sources: SourceFile[],
	budget: Budget = standard
): SourceFile[] {
	return dependencyContext(cwd, sources, budget).files;
}

/**
 * The files a module imports, two levels deep: by relative path or by an alias of its package, for
 * values and for types. A row often turns on a value or a shape that lives there (a route path, an
 * id pattern, an error message, the fields of a prop); without it the model can only guess.
 * A forwarding index file is replaced by the file that declares the imported name. The files the
 * module needs at run time by relative path come first. A file in `withheld` is never read. A file
 * over the size left is shown as its exported signatures, and left out and listed when even those
 * do not fit.
 */
export function dependencyContext(
	cwd: string,
	sources: SourceFile[],
	budget: Budget = standard,
	withheld: string[] = []
): DependencyContext {
	const seen = new Set([...sources.map((source) => source.name), ...withheld]);
	const context: DependencyContext = { files: [], omitted: [] };
	let used = 0;
	let level = sources;
	for (let depth = 0; depth < budget.depth; depth++) {
		const next: SourceFile[] = [];
		const names = level
			.flatMap((source) => importedFiles(cwd, source))
			.sort((a, b) => a.rank - b.rank)
			.map(({ name }) => name);
		for (const name of names) {
			if (seen.has(name)) continue;
			seen.add(name);
			const whole = readFileSync(resolve(cwd, name), 'utf8');
			const text = fitted(name, whole, budget, budget.total - used);
			if (text === undefined) context.omitted.push(name);
			else {
				used += text.length;
				context.files.push({ name, text });
				next.push({ name, text: whole });
			}
		}
		level = next;
	}
	return context;
}

/** The file as the prompt shows it within the room left; undefined when it has to be left out. */
function fitted(name: string, text: string, budget: Budget, room: number): string | undefined {
	if (text.length <= Math.min(budget.file, room)) return text;
	const outline = exportedOutline(name, text);
	const short =
		outline &&
		`[cut for size: the exported signatures of a file of ${text.length} characters, bodies left out]\n${outline}`;
	if (short && short.length <= Math.min(budget.file, room)) return short;
	// Only the limit for one file stands in the way: the start of the file is still worth showing.
	if (room < budget.file) return undefined;
	const shown = (outline ?? text).slice(0, budget.file);
	return `${shown}\n[cut for size: the first ${shown.length} characters of ${outline ? 'the exported signatures' : 'the file'}]`;
}

function importedFiles(cwd: string, source: SourceFile): { name: string; rank: number }[] {
	return [...source.text.matchAll(imported)].flatMap(([, typeOnly, clause, specifier]) => {
		const file = resolveImport(cwd, source.name, specifier);
		if (!file) return [];
		const declared = declaringFiles(cwd, file, importedNames(clause));
		const rank = !typeOnly && specifier.startsWith('.') ? 0 : 1;
		return (declared.length ? declared : [file]).map((name) => ({ name, rank }));
	});
}

function importedNames(clause: string): string[] {
	const braces = /\{([^}]*)\}/.exec(clause)?.[1] ?? '';
	return braces
		.split(',')
		.map((name) => name.trim().replace(/^type\s+/, ''))
		.filter(Boolean)
		.map((name) => name.split(/\s+as\s+/)[0]);
}

/** Where a forwarding file gets the wanted names from; empty when the file declares them itself. */
function declaringFiles(cwd: string, file: string, names: string[]): string[] {
	const text = readFileSync(resolve(cwd, file), 'utf8');
	const targets = new Set<string>();
	for (const [, list, specifier] of text.matchAll(forwarded)) {
		const exported = list.split(',').map((name) =>
			name
				.trim()
				.replace(/^type\s+/, '')
				.split(/\s+as\s+/)
				.at(-1)
		);
		if (!names.some((name) => exported.includes(name))) continue;
		const target = resolveImport(cwd, file, specifier);
		if (target) targets.add(target);
	}
	return [...targets];
}

/** A source file of this checkout that an import names: relative or by an alias of the package. */
function resolveImport(cwd: string, from: string, specifier: string): string | undefined {
	const base = importTarget(cwd, from, specifier);
	if (!base) return undefined;
	for (const ending of endings) {
		const file = base + ending;
		const name = relative(cwd, file);
		if (name.startsWith('..') || name.includes('node_modules/')) continue;
		if (existsSync(file) && statSync(file).isFile() && /\.(?:ts|svelte)$/.test(file)) return name;
	}
}
