// @harness-uid u_kw7hf3onif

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
