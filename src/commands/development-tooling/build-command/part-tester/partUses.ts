// @harness-uid u_kw7hf3onif
import { posix } from 'node:path';
import type { RowFailure } from './partTester.types';

const scripts = /<script[\s\S]*?<\/script>/g;
const comments = /<!--[\s\S]*?-->/g;
/** A default import, alone or before named ones: `import Row, { example } from './Row.svelte'`. */
const defaultImport = /import\s+([A-Za-z_$][\w$]*)\s*(?:,\s*\{[^}]*\}\s*)?from\s*['"]([^'"]+)['"]/g;

/** A relative import names one file; an alias is known only by the path after its first name. */
const names = (target: string, specifier: string, child: string) =>
	specifier.startsWith('.')
		? posix.join(posix.dirname(target), specifier) === child
		: child.endsWith(specifier.replace(/^[^/]*/, ''));

const tag = (name: string) => new RegExp(`<${name.replace(/\$/g, '\\$')}[\\s/>]`);

/**
 * Pure: the planned parts a built part's source does not import and render as a tag. A part
 * that draws one again inline shows the same rows, so only its source tells them apart. A
 * shared layout part (`layouts`) is said to be that: the one every page uses.
 */
export function composeFailures(
	source: string,
	target: string,
	uses: string[],
	layouts: string[] = []
): RowFailure[] {
	const imports = [...source.matchAll(defaultImport)];
	const markup = source.replace(scripts, '').replace(comments, '');
	const children = [...new Set([...uses, ...layouts])];
	return children.flatMap((child) => {
		const local = imports.filter(([, , specifier]) => names(target, specifier, child));
		if (local.some(([, name]) => tag(name).test(markup))) return [];
		const file = posix.basename(child);
		const shared = `the shared layout component ${file} is imported and rendered: every page uses the same one and none draws its own`;
		const planned = `${file} is imported and rendered: the plan builds this part from it`;
		return [
			{
				...{ row: child, check: 'compose' as const, viewport: 'source' },
				expected: layouts.includes(child) ? shared : planned,
				seen: local.length
					? `imported as ${local[0][1]} but never rendered`
					: 'no import of it: drawn again inline or left out'
			}
		];
	});
}
