// @harness-uid u_kw7hf3onif
import { topLevel } from './propCompat';

const quotes = new Set(['"', "'", '`']);

/** The object that the declaration `declared` matches opens, without its outer braces. */
function objectAfter(source: string, declared: RegExp): string | undefined {
	const found = declared.exec(source);
	if (!found) return undefined;
	const start = found.index + found[0].length - 1;
	let [depth, quote] = [0, ''];
	for (let index = start; index < source.length; index++) {
		const char = source[index];
		if (quote) quote = char === quote && source[index - 1] !== '\\' ? '' : quote;
		else if (quotes.has(char)) quote = char;
		else if (char === '{') depth++;
		else if (char === '}' && --depth === 0) return source.slice(start + 1, index);
	}
	return undefined;
}

/** The object a part's `<script module>` exports under a name, without its outer braces. */
export const exported = (source: string, name: string) =>
	objectAfter(source, new RegExp(`export\\s+const\\s+${name}\\b[^=;]*=(?!>)\\s*\\{`));

/** The object any `const` of a module names, exported or not, without its outer braces. */
export const declaredObject = (source: string, name: string) =>
	objectAfter(source, new RegExp(`(?:export\\s+)?const\\s+${name}\\b[^=;]*=(?!>)\\s*\\{`));

/** Text as written, less what a formatter moves: spacing and a comma before a closing bracket. */
export const squeezed = (text: string) => text.replace(/\s+/g, '').replace(/,(?=[}\]])/g, '');

/** The entries of `examples` by page name, a getter under its own; none when it exports none. */
function pageEntries(source: string): Map<string, string> {
	const entries = topLevel(exported(source, 'examples') ?? '', ',').map((entry) => {
		const name = /^(?:get\s+)?['"]?([\w$]+)['"]?\s*[:(]/.exec(entry)?.[1] ?? entry;
		return [name, squeezed(entry)] as const;
	});
	return new Map(entries);
}

/**
 * Pure: the fixtures of earlier pages that an edit of a shared part changed or removed. Every
 * page that reuses the part is judged with its own entry of `examples`, and the first page with
 * the default `example`: an edit for one more page may add an entry and must leave the rest as
 * written. Empty when all of them stand.
 */
export function exampleBreaks(before: string, after: string): string[] {
	const [was, now] = [exported(before, 'example'), exported(after, 'example')];
	const kept = was === undefined || (now !== undefined && squeezed(was) === squeezed(now));
	const pages = pageEntries(after);
	const changed = [...pageEntries(before)]
		.filter(([name, entry]) => pages.get(name) !== entry)
		.map(([name]) => `examples.${name}`);
	return [...(kept ? [] : ['example']), ...changed];
}

/** Pure: the part exports an example of its own for the page, so the tester renders it with that. */
export const hasPageExample = (source: string, page: string) => pageEntries(source).has(page);
