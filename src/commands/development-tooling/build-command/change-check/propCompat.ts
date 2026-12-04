// @harness-uid u_kw7hf3onif
import type { DeclaredProp } from './propCompat.types';

const pairs: Record<string, string> = { '{': '}', '(': ')', '[': ']' };
const quotes = new Set(['"', "'", '`']);

/** Split at the commas of one nesting level: defaults may hold objects, calls and strings. */
export function topLevel(text: string, separator: string) {
	const parts: string[] = [];
	const closing: string[] = [];
	let quote = '';
	let start = 0;
	for (const [index, char] of [...text].entries()) {
		if (quote) quote = char === quote && text[index - 1] !== '\\' ? '' : quote;
		else if (quotes.has(char)) quote = char;
		else if (pairs[char]) closing.push(pairs[char]);
		else if (char === closing.at(-1)) closing.pop();
		else if (char === separator && !closing.length) {
			parts.push(text.slice(start, index));
			start = index + 1;
		}
	}
	return [...parts, text.slice(start)].map((part) => part.trim()).filter(Boolean);
}

/** The destructuring pattern before `= $props(`, braces balanced, and the type after it. */
function propsPattern(source: string) {
	const call = source.indexOf('$props(');
	const start = source.indexOf('{', source.lastIndexOf('let', call));
	if (call < 0 || start < 0 || start > call) return undefined;
	let depth = 0;
	for (let index = start; index < call; index++) {
		if (source[index] === '{') depth++;
		if (source[index] === '}' && --depth === 0)
			return { pattern: source.slice(start + 1, index), type: source.slice(index + 1, call) };
	}
	return undefined;
}

/** The props a Svelte part takes; undefined when it reads them in a way this cannot follow. */
function declared(source: string): DeclaredProp[] | undefined {
	if (!source.includes('$props(')) return [];
	const found = propsPattern(source);
	if (!found) return undefined;
	const named = /^\s*:\s*[A-Z]\w*\s*=\s*$/.test(found.type);
	const types = named ? source : found.type;
	return topLevel(found.pattern, ',')
		.filter((entry) => !entry.startsWith('...'))
		.map((entry) => {
			const [left, ...rest] = topLevel(entry, '=');
			const name = left.split(':')[0].trim();
			const fallback = rest.length ? rest.join('=').trim() : undefined;
			const marked = new RegExp(`\\b${name}\\?\\s*:`).test(types);
			return { name, fallback, optional: fallback !== undefined || marked };
		});
}

/**
 * Pure: what an edit of a shared Svelte part breaks for the parts that already use it. Only an
 * additive change is compatible: every prop keeps its name and default, and a new prop is
 * optional. Empty when nothing breaks or the props cannot be read; the users' tests still run.
 * @pure
 */
export function propBreaks(before: string, after: string): string[] {
	const was = declared(before);
	const now = declared(after);
	if (!was || !now) return [];
	const kept = was.flatMap((prop) =>
		propBreak(
			prop,
			now.find((row) => row.name === prop.name)
		)
	);
	const added = now
		.filter((prop) => !prop.optional && !was.some((row) => row.name === prop.name))
		.map((prop) => `new prop "${prop.name}" is required; it must be optional`);
	return [...kept, ...added];
}

/** What one existing prop lost: its name, its default or being optional. */
function propBreak(prop: DeclaredProp, next?: DeclaredProp): string[] {
	if (!next) return [`prop "${prop.name}" was removed or renamed`];
	const [was, now] = [prop.fallback ?? 'none', next.fallback ?? 'none'];
	if (was !== now) return [`the default of prop "${prop.name}" changed from ${was} to ${now}`];
	return prop.optional && !next.optional ? [`prop "${prop.name}" became required`] : [];
}
