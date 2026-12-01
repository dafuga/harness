/**
 * A deliberately small CSS selector subset for static SSR HTML: selector lists, descendant and
 * child combinators, and compounds of `*`, tag, `#id`, `.class` and `[attr]` / `[attr<op>value]`
 * with op one of = ~= |= ^= $= *=. Anything else throws UnsupportedSelectorError so a caller
 * never mistakes "not understood" for "matched nothing".
 */
export class UnsupportedSelectorError extends Error {
	constructor(selector: string, detail: string) {
		super(`Unsupported selector ${JSON.stringify(selector)}: ${detail}.`);
		this.name = 'UnsupportedSelectorError';
	}
}

export interface SelectorElement {
	tag: string;
	attrs: Record<string, string>;
}

interface AttrTest {
	name: string;
	op?: string;
	value?: string;
}

interface Compound {
	tag?: string;
	ids: string[];
	classes: string[];
	attrs: AttrTest[];
}

interface Step {
	combinator: ' ' | '>';
	compound: Compound;
}

const IDENT = '-?[_a-zA-Z][_a-zA-Z0-9-]*';
const PART = new RegExp(
	`^(?:(\\*|${IDENT})|#(${IDENT})|\\.(${IDENT})|\\[(${IDENT})(?:([~|^$*]?=)(?:"([^"]*)"|'([^']*)'|(${IDENT})))?\\])`
);

function parseCompound(text: string, selector: string): Compound {
	const compound: Compound = { ids: [], classes: [], attrs: [] };
	let rest = text;
	let first = true;
	while (rest.length > 0) {
		const m = PART.exec(rest);
		if (!m) throw new UnsupportedSelectorError(selector, `cannot read ${JSON.stringify(rest)}`);
		if (m[1] !== undefined) {
			if (!first) throw new UnsupportedSelectorError(selector, 'tag must start a compound');
			if (m[1] !== '*') compound.tag = m[1].toLowerCase();
		} else if (m[2] !== undefined) compound.ids.push(m[2]);
		else if (m[3] !== undefined) compound.classes.push(m[3]);
		else {
			const value = m[6] ?? m[7] ?? m[8];
			compound.attrs.push({ name: m[4].toLowerCase(), op: m[5], value });
		}
		rest = rest.slice(m[0].length);
		first = false;
	}
	return compound;
}

/** Splits on separator characters outside brackets and quotes; separators become tokens. */
function tokenize(text: string, separators: string): string[] {
	const tokens: string[] = [];
	let current = '';
	let quote = '';
	let bracket = false;
	for (const ch of text) {
		if (quote) quote = ch === quote ? '' : quote;
		else if (ch === '"' || ch === "'") quote = bracket ? ch : '';
		else if (ch === '[' || ch === ']') bracket = ch === '[';
		if (!quote && !bracket && separators.includes(ch)) {
			tokens.push(current, ch);
			current = '';
		} else current += ch;
	}
	tokens.push(current);
	return tokens;
}

function parseComplex(text: string, selector: string): Step[] {
	const tokens = tokenize(text, ' \t\n>').filter((t) => t.trim().length > 0);
	const steps: Step[] = [];
	let combinator: ' ' | '>' = ' ';
	for (const token of tokens) {
		if (token === '>') {
			if (steps.length === 0 || combinator === '>') {
				throw new UnsupportedSelectorError(selector, 'misplaced child combinator');
			}
			combinator = '>';
			continue;
		}
		steps.push({ combinator, compound: parseCompound(token, selector) });
		combinator = ' ';
	}
	if (steps.length === 0 || combinator === '>') {
		throw new UnsupportedSelectorError(selector, 'empty selector');
	}
	return steps;
}

/** Parses a selector list; throws UnsupportedSelectorError for anything outside the subset. */
export function parseSelector(selector: string): Step[][] {
	return tokenize(selector, ',')
		.filter((t) => t !== ',')
		.map((part) => parseComplex(part, selector));
}

function attrMatches(el: SelectorElement, test: AttrTest): boolean {
	if (!Object.hasOwn(el.attrs, test.name)) return false;
	const actual = el.attrs[test.name];
	const v = test.value ?? '';
	switch (test.op) {
		case undefined:
			return true;
		case '=':
			return actual === v;
		case '~=':
			return v.length > 0 && actual.split(/\s+/).includes(v);
		case '|=':
			return actual === v || actual.startsWith(`${v}-`);
		case '^=':
			return v.length > 0 && actual.startsWith(v);
		case '$=':
			return v.length > 0 && actual.endsWith(v);
		default:
			return v.length > 0 && actual.includes(v);
	}
}

function compoundMatches(el: SelectorElement, c: Compound): boolean {
	if (c.tag && el.tag !== c.tag) return false;
	if (c.ids.some((id) => el.attrs.id !== id)) return false;
	const classes = (el.attrs.class ?? '').split(/\s+/);
	if (c.classes.some((name) => !classes.includes(name))) return false;
	return c.attrs.every((test) => attrMatches(el, test));
}

function matchFrom(steps: Step[], index: number, chain: SelectorElement[], at: number): boolean {
	if (!compoundMatches(chain[at], steps[index].compound)) return false;
	if (index === 0) return true;
	if (steps[index].combinator === '>') {
		return at > 0 && matchFrom(steps, index - 1, chain, at - 1);
	}
	for (let i = at - 1; i >= 0; i--) {
		if (matchFrom(steps, index - 1, chain, i)) return true;
	}
	return false;
}

/** `chain` is the element's ancestors (outermost first) followed by the element itself. */
export function selectorMatches(list: Step[][], chain: SelectorElement[]): boolean {
	return list.some((steps) => matchFrom(steps, steps.length - 1, chain, chain.length - 1));
}
