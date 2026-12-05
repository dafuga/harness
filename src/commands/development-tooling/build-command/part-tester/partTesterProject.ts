// @harness-uid u_kw7hf3onif
import { readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import type { TesterProject } from './partTester.types';

/** The approved designs are drawn in the light theme, whichever app a page is built into. */
const html = 'lang="en" data-theme="light"';

/** Where SvelteKit keeps the layout that every page of a package is rendered inside. */
const rootLayout = 'src/routes/+layout.svelte';

/** A style sheet a layout imports for its effect alone, as `import '../lib/styles/app.css'`. */
const sheetImport = /^\s*import\s+['"]([^'"]+\.(?:css|scss|sass|less|pcss|postcss))['"]/gm;

/**
 * The global style sheets an app loads on every page: the ones the package's own root layout
 * imports, in its order. A relative import is named from the package root, as Vite serves it;
 * an aliased one stays as written. None for a package without a root layout.
 */
function layoutStyles(repo: string, root: string): string[] {
	let layout: string;
	try {
		layout = readFileSync(join(repo, root, rootLayout), 'utf8');
	} catch {
		return [];
	}
	return [...layout.matchAll(sheetImport)].map(([, sheet]) =>
		sheet.startsWith('.') ? posix.join('/', posix.dirname(rootLayout), sheet) : sheet
	);
}

/**
 * The project a part's file belongs to, in the repository the part is built in. It is rendered
 * as its own app renders a page: in the sheets its root layout imports.
 */
export function partTesterProject(target: string, repo = process.cwd()): TesterProject {
	const root = /^(packages\/[^/]+)\//.exec(target)?.[1] ?? '.';
	return { root, styles: layoutStyles(repo, root), html };
}
