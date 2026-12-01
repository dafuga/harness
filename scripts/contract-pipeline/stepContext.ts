// @harness-uid u_h2cj5iwl23
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

type SourceFile = { name: string; text: string };
type Budget = { file: number; total: number; depth: number };

const endings = ['', '.ts', '.svelte', '/index.ts'];
const imported = /^\s*import\s+(?!type\b)([^'"]*?)\s+from\s+['"](\.{1,2}\/[^'"]+)['"]/gm;
const forwarded = /export\s*\{([^}]*)\}\s*from\s*['"](\.{1,2}\/[^'"]+)['"]/g;

/**
 * The files a module needs at run time, two levels deep. A row often turns on a value that lives
 * there (a route path, an id pattern, an error message); without it the model can only guess.
 * A forwarding index file is replaced by the file that declares the imported name.
 */
export function dependencySources(
	cwd: string,
	sources: SourceFile[],
	budget: Budget = { file: 7_000, total: 30_000, depth: 2 }
): SourceFile[] {
	const seen = new Set(sources.map((source) => source.name));
	const found: SourceFile[] = [];
	let used = 0;
	let level = sources;
	for (let depth = 0; depth < budget.depth; depth++) {
		const next: SourceFile[] = [];
		for (const name of level.flatMap((source) => importedFiles(cwd, source))) {
			if (seen.has(name) || used >= budget.total) continue;
			seen.add(name);
			const text = readFileSync(resolve(cwd, name), 'utf8').slice(0, budget.file);
			used += text.length;
			next.push({ name, text });
		}
		found.push(...next);
		level = next;
	}
	return found;
}

function importedFiles(cwd: string, source: SourceFile): string[] {
	return [...source.text.matchAll(imported)].flatMap(([, clause, specifier]) => {
		const file = resolveImport(cwd, source.name, specifier);
		if (!file) return [];
		const declared = declaringFiles(cwd, file, importedNames(clause));
		return declared.length ? declared : [file];
	});
}

function importedNames(clause: string): string[] {
	const braces = /\{([^}]*)\}/.exec(clause)?.[1] ?? '';
	return braces
		.split(',')
		.map((name) => name.trim())
		.filter((name) => name && !name.startsWith('type '))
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
				.split(/\s+as\s+/)
				.at(-1)
		);
		if (!names.some((name) => exported.includes(name))) continue;
		const target = resolveImport(cwd, file, specifier);
		if (target) targets.add(target);
	}
	return [...targets];
}

function resolveImport(cwd: string, from: string, specifier: string): string | undefined {
	const base = join(dirname(resolve(cwd, from)), specifier.replace(/\.js$/, ''));
	for (const ending of endings) {
		const file = base + ending;
		if (existsSync(file) && statSync(file).isFile() && /\.(?:ts|svelte)$/.test(file))
			return relative(cwd, file);
	}
}
