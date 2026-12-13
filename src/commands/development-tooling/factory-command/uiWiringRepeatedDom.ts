// @harness-uid u_kw7hf3onif
// Repeated sibling structures in actual artboard DOM: one collection per
// parent+tag group whose items share the same Open affordance (Tasks list),
// with nested item fields present in every item. Stat tiles whose action
// differs per tile (Home counts) are not collections.
import { inferRoutePath } from './uiWiringGuard';
import { normalizeRepeatedSelector, routeTemplate, segmentLabel } from './uiWiringRepeated';
import type { RepeatedCollection, RepeatedItemField } from './uiWiringRepeated.types';

interface DomNode {
	tag: string;
	id?: string;
	classes: string[];
	href?: string;
	aria?: string;
	text: string;
	children: DomNode[];
}

const voidTags = new Set([
	'area',
	'base',
	'br',
	'col',
	'embed',
	'hr',
	'img',
	'input',
	'link',
	'meta',
	'source',
	'track',
	'wbr'
]);
const textTags = new Set(['h2', 'h3', 'h4', 'p', 'span', 'figcaption', 'summary']);
const skippedAncestors = new Set(['#root', 'html', 'head', 'body']);

function parseAttrs(raw: string): Record<string, string> {
	const attrs: Record<string, string> = {};
	const re = /([\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
	let match: RegExpExecArray | null;
	while ((match = re.exec(raw))) attrs[match[1]] = match[2] ?? match[3] ?? '';
	return attrs;
}

function makeNode(tag: string, rawAttrs: string): DomNode {
	const attrs = parseAttrs(rawAttrs);
	return {
		tag,
		...(attrs.id ? { id: attrs.id } : {}),
		classes: (attrs.class ?? '').split(/\s+/).filter(Boolean),
		...(attrs.href ? { href: attrs.href } : {}),
		...(attrs['aria-label'] ? { aria: attrs['aria-label'] } : {}),
		text: '',
		children: []
	};
}

function appendText(node: DomNode, text: string) {
	if (text) node.text += (node.text ? ' ' : '') + text;
}

function closeTo(stack: DomNode[], tag: string) {
	for (let i = stack.length - 1; i > 0; i--)
		if (stack[i].tag === tag) {
			stack.length = i;
			return;
		}
}

function parseDom(html: string): DomNode {
	const clean = html
		.replace(/<!--[\s\S]*?-->/g, ' ')
		.replace(/<(svg|script|style)\b[\s\S]*?<\/\1\s*>/gi, ' ');
	const root: DomNode = { tag: '#root', classes: [], text: '', children: [] };
	const stack = [root];
	const token = /<(\/?)([a-zA-Z][\w-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g;
	let last = 0;
	let match: RegExpExecArray | null;
	while ((match = token.exec(clean))) {
		appendText(stack[stack.length - 1], clean.slice(last, match.index).replace(/\s+/g, ' ').trim());
		last = token.lastIndex;
		const tag = match[2].toLowerCase();
		if (match[1] === '/') closeTo(stack, tag);
		else {
			const node = makeNode(tag, match[3]);
			stack[stack.length - 1].children.push(node);
			if (!voidTags.has(tag) && !/\/\s*$/.test(match[3])) stack.push(node);
		}
	}
	return root;
}

function descendants(node: DomNode, out: DomNode[] = []): DomNode[] {
	for (const child of node.children) {
		out.push(child);
		descendants(child, out);
	}
	return out;
}

function fieldSignatures(item: DomNode): Set<string> {
	const sigs = new Set<string>();
	for (const el of descendants(item)) {
		if (el.tag === 'button' || el.tag === 'a') continue;
		if (el.classes[0]) sigs.add('.' + el.classes[0]);
		else if (textTags.has(el.tag) && el.text) sigs.add(el.tag);
	}
	return sigs;
}

function openSelector(el: DomNode): string {
	if (el.id) return `${el.tag}#${normalizeRepeatedSelector('#' + el.id).slice(1)}`;
	if (el.classes[0]) return `${el.tag}.${el.classes[0]}`;
	return el.tag;
}

function openOf(item: DomNode): RepeatedCollection['open'] {
	const el = descendants(item).find((d) => d.tag === 'button' || d.tag === 'a');
	if (!el) return undefined;
	const label = (el.aria ?? el.text).replace(/\s+/g, ' ').trim();
	const route = el.href?.startsWith('/')
		? routeTemplate(el.href)
		: inferRoutePath({ tag: el.tag, label, attributes: {} });
	return { selector: openSelector(el), label, ...(route ? { route } : {}) };
}

function segmentOf(node: DomNode): string {
	return openSelector(node);
}

function sharedOpen(group: DomNode[]): RepeatedCollection['open'] {
	const opens = group.map(openOf);
	const first = opens[0];
	if (!first) return undefined;
	return opens.every((o) => o?.selector === first.selector && o?.label === first.label)
		? first
		: undefined;
}

function collectGroup(
	node: DomNode,
	tag: string,
	group: DomNode[],
	ancestors: string[]
): RepeatedCollection | undefined {
	const open = sharedOpen(group);
	if (!open) return undefined;
	const sets = group.map(fieldSignatures);
	const shared = [...sets[0]].filter((sig) => sets.every((s) => s.has(sig))).sort();
	const containerSelector = [...ancestors, segmentOf(node)].join(' ') + ` > ${tag}`;
	const itemFields: RepeatedItemField[] = shared.map((selector) => ({
		selector,
		label: segmentLabel(selector)
	}));
	return { containerSelector, itemFields, open };
}

/** Detect repeated sibling structures in actual artboard DOM. */
export function repeatedCollections(html: string): RepeatedCollection[] {
	const out: RepeatedCollection[] = [];
	const seen = new Set<string>();
	const walk = (node: DomNode, ancestors: string[]) => {
		const byTag = new Map<string, DomNode[]>();
		for (const child of node.children)
			byTag.set(child.tag, [...(byTag.get(child.tag) ?? []), child]);
		for (const [tag, group] of byTag) {
			if (group.length < 2) continue;
			const collection = collectGroup(node, tag, group, ancestors);
			if (!collection) continue;
			const key = collection.containerSelector + '|' + collection.open?.selector;
			if (seen.has(key)) continue;
			seen.add(key);
			out.push(collection);
		}
		const next = skippedAncestors.has(node.tag) ? ancestors : [...ancestors, segmentOf(node)];
		for (const child of node.children) walk(child, next);
	};
	walk(parseDom(html), []);
	return out;
}
