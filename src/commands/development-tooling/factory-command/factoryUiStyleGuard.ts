import postcss from 'postcss';
import { parse } from 'svelte/compiler';
import { designIssue, inlineStyle } from './factoryUiStyleLiterals';

function filesFrom(code: string): unknown[] {
	let input;
	try {
		if (typeof code !== 'string') throw new Error();
		input = JSON.parse(code);
	} catch {
		throw new Error('code invalid JSON');
	}
	if (
		!input ||
		Object.keys(input).length !== 1 ||
		!Array.isArray(input.files) ||
		!input.files.length
	)
		throw new Error('code.files invalid array');
	return input.files;
}

function checkPath(path: unknown, field: string, paths: Set<string>): void {
	if (
		typeof path !== 'string' ||
		!/^(?:[\w-]+\/)*[\w-][\w.-]*\.svelte$/.test(path) ||
		paths.has(path)
	)
		throw new Error(field + '.path invalid Svelte path');
	paths.add(path);
}

function readSource(entry: unknown, field: string, paths: Set<string>): string {
	if (
		!entry ||
		typeof entry !== 'object' ||
		Object.keys(entry).length !== 2 ||
		!('path' in entry) ||
		!('content' in entry)
	)
		throw new Error(field + ' invalid file');
	const { path, content } = entry;
	checkPath(path, field, paths);
	if (typeof content !== 'string' || !content.trim())
		throw new Error(field + '.content invalid source');
	return content;
}

function inspectCss(css: string, widths: number[]): string | undefined {
	const root = postcss.parse(css);
	let issue;
	root.walkDecls(({ prop, value }) => {
		issue = designIssue(prop, value);
		return issue ? false : undefined;
	});
	if (issue) return issue;
	root.walkAtRules(/^(?:media|container)$/, (rule) => {
		for (const match of rule.params.matchAll(/(?:min|max)-(?:width|height):\s*(\d+)px/g)) {
			if (!widths.some((width) => Math.abs(width - Number(match[1])) <= 1)) {
				issue = 'undocumented breakpoint';
				return false;
			}
		}
		return undefined;
	});
	return issue;
}

function inspectInline(html: unknown, widths: number[]): string | undefined {
	const stack: unknown[] = [html];
	while (stack.length) {
		const node = stack.pop();
		if (!node || typeof node !== 'object') continue;
		const inline = inlineStyle(node as Record<string, unknown>);
		if (inline) {
			const issue = inspectCss('inline {' + inline + '}', widths);
			if (issue) return issue;
		}
		for (const child of Object.values(node)) stack.push(child);
	}
	return undefined;
}

function inspectSource(source: string, tokens: Set<string>, widths: number[]): string | undefined {
	for (const match of source.matchAll(/var\(\s*(--hx-[\w-]+)/g))
		if (!tokens.has(match[1])) return 'unknown public token';
	try {
		const ast = parse(source);
		if (ast.css) {
			const issue = inspectCss(ast.css.content.styles, widths);
			if (issue) return issue;
		}
		return inspectInline(ast.html, widths);
	} catch {
		return 'invalid syntax';
	}
}

/** Admit the generated bundle without evaluating scripts or resolving model-supplied paths. */
export function assertUiStyleTokens(
	code: string,
	catalog: { tokens: string[]; breakpoints: number[] }
): void {
	if (
		!Array.isArray(catalog?.tokens) ||
		!catalog.tokens.length ||
		!catalog.tokens.every((name) => typeof name === 'string' && /^--hx-[\w-]+$/.test(name)) ||
		!Array.isArray(catalog.breakpoints) ||
		!catalog.breakpoints.length ||
		!catalog.breakpoints.every((width) => Number.isSafeInteger(width) && width > 0)
	)
		throw new Error('catalog invalid tokens or breakpoints');
	const tokens = new Set(catalog.tokens);
	const paths = new Set<string>();
	for (const [index, entry] of filesFrom(code).entries()) {
		const field = 'code.files[' + index + ']';
		const source = readSource(entry, field, paths);
		const issue = inspectSource(source, tokens, catalog.breakpoints);
		if (issue) throw new Error(field + '.content ' + issue);
	}
}
