// @harness-uid u_kw7hf3onif
import type { Declared, TokenBlock } from './designArtboardTokens.types';

/** A failure names this many properties at most, so the next model reads a short correction. */
const named = 12;

const withoutComments = (html: string) =>
	html.replace(/<!--[\s\S]*?-->/g, '').replace(/\/\*[\s\S]*?\*\//g, '');

/**
 * The custom properties an artboard reads with var() and defines nowhere in its own HTML, by
 * name. A fallback value does not define one: it only hides that the property is unset.
 * @pure
 */
export function undefinedProperties(html: string): string[] {
	const source = withoutComments(html);
	const defined = new Set<string>();
	for (const [, name] of source.matchAll(/(?:^|[;{\s"'])(--[\w-]+)\s*:/g)) defined.add(name);
	for (const [, name] of source.matchAll(/@property\s+(--[\w-]+)/g)) defined.add(name);
	const used = new Set<string>();
	for (const [, name] of source.matchAll(/var\(\s*(--[\w-]+)/g)) used.add(name);
	return [...used].filter((name) => !defined.has(name)).sort();
}

/** What to tell the model when a drawn artboard reads properties it never defines. @pure */
export function undefinedFailure(html: string): string | undefined {
	const unset = undefinedProperties(html);
	if (!unset.length) return undefined;
	const more = unset.length > named ? ' and ' + (unset.length - named) + ' more' : '';
	return (
		'it never defines ' +
		(unset.slice(0, named).join(', ') + more) +
		' but reads ' +
		(unset.length === 1 ? 'it' : 'them') +
		' with var(), so the browser draws its own default there; a fallback value only hides that. ' +
		'Use only custom properties the artboard defines.'
	);
}

const rootRule = /^:root(\[data-theme=(["']?)(?:dark|light)\2\])?$/;

/** Whether a rule holds an artboard's own tokens: `:root` or its themed form. @pure */
export const isRootRule = (selector: string): boolean => rootRule.test(selector.trim());

function declared(where: string, body: string): Declared[] {
	return body.split(';').flatMap((part) => {
		const colon = part.indexOf(':');
		const name = part.slice(0, colon).trim();
		return colon > 0 && name ? [{ where, name, value: part.slice(colon + 1).trim() }] : [];
	});
}

/**
 * Every CSS declaration an artboard makes: in its style elements, in style attributes and in
 * the SVG attributes that paint. Comments are left out; at-rules are read through.
 * @pure
 */
export function declarations(html: string): Declared[] {
	const source = withoutComments(html);
	const found: Declared[] = [];
	for (const [, css] of source.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi))
		for (const [, selector, body] of css.matchAll(/([^{}]*)\{([^{}]*)\}/g))
			found.push(...declared(selector.trim(), body));
	for (const [, , double, single] of source.matchAll(/\sstyle\s*=\s*("([^"]*)"|'([^']*)')/gi))
		found.push(...declared('a style attribute', double ?? single ?? ''));
	const painted =
		/\s(fill|stroke|stop-color|flood-color|lighting-color|color)\s*=\s*["']([^"']*)/gi;
	for (const [, name, value] of source.matchAll(painted))
		found.push({ where: 'an attribute', name: name.toLowerCase(), value: value.trim() });
	return found;
}

const themeOf = (selector: string) =>
	(/light|dark/.exec(selector)?.[0] ?? 'base') as 'base' | 'light' | 'dark';

/** One artboard's own tokens as each theme shows them: a later rule replaces an earlier one. */
function themed(html: string): TokenBlock {
	const rules: Record<'base' | 'light' | 'dark', Record<string, string>> = {
		base: {},
		light: {},
		dark: {}
	};
	for (const { where, name, value } of declarations(html)) {
		if (!name.startsWith('--') || !isRootRule(where)) continue;
		rules[themeOf(where)][name] = value;
	}
	return { light: { ...rules.base, ...rules.light }, dark: { ...rules.base, ...rules.dark } };
}

/**
 * The tokens some artboards define on :root, as one block. The first artboard that defines a
 * property gives both its values: the one its light theme shows, and its dark one where that
 * differs. Nothing when none defines any.
 * @pure
 */
export function tokenBlock(artboards: string[]): TokenBlock | undefined {
	const block: TokenBlock = { light: {}, dark: {} };
	for (const own of artboards.map(themed))
		for (const name of new Set([...Object.keys(own.light), ...Object.keys(own.dark)])) {
			if (name in block.light) continue;
			block.light[name] = own.light[name] ?? own.dark[name];
			if (name in own.dark && own.dark[name] !== block.light[name])
				block.dark[name] = own.dark[name];
		}
	return Object.keys(block.light).length ? block : undefined;
}

const rule = (selector: string, values: Record<string, string>) =>
	selector +
	'{' +
	Object.entries(values)
		.map(([name, value]) => name + ':' + value)
		.join(';') +
	'}';

/** The block as CSS: light values on :root, dark ones under the dark theme. @pure */
export const tokenCss = (block: TokenBlock): string =>
	rule(':root', block.light) +
	(Object.keys(block.dark).length ? '\n' + rule(':root[data-theme="dark"]', block.dark) : '');

/** An artboard with the shared block written ahead of its own styles. @pure */
export function withTokens(html: string, block: TokenBlock): string {
	const style = '<style data-design-tokens>\n' + tokenCss(block) + '\n</style>';
	const at = /^\s*(?:<!doctype[^>]*>)?(?:\s*<html[^>]*>)?(?:\s*<head[^>]*>)?/i.exec(html)![0]
		.length;
	return html.slice(0, at) + '\n' + style + html.slice(at);
}
