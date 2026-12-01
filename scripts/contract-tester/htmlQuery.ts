export interface HtmlNode {
	tag: string;
	attrs: Record<string, string>;
	children: Array<HtmlNode | string>;
}

const VOID_TAGS = new Set([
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
	'param',
	'source',
	'track',
	'wbr'
]);

function decodeEntities(text: string): string {
	return text
		.replaceAll('&amp;', '&')
		.replaceAll('&lt;', '<')
		.replaceAll('&gt;', '>')
		.replaceAll('&quot;', '"')
		.replaceAll('&#39;', "'");
}

function parseAttrs(raw: string): Record<string, string> {
	const attrs: Record<string, string> = {};
	const regex = /([a-zA-Z0-9_:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
	let match: RegExpExecArray | null;
	while ((match = regex.exec(raw))) {
		const key = match[1].toLowerCase();
		const value = match[2] ?? match[3] ?? match[4] ?? '';
		attrs[key] = decodeEntities(value);
	}
	return attrs;
}

export function parseHtml(html: string): HtmlNode {
	const root: HtmlNode = { tag: '#root', attrs: {}, children: [] };
	const stack: HtmlNode[] = [root];
	const clean = html.replace(/<!--[\s\S]*?-->/g, '');
	const token = /<\/?[^>]+>|[^<]+/g;
	let match: RegExpExecArray | null;
	while ((match = token.exec(clean))) {
		const part = match[0];
		const top = stack[stack.length - 1];
		if (!part.startsWith('<')) {
			top.children.push(decodeEntities(part));
			continue;
		}
		if (part.startsWith('</')) {
			if (stack.length > 1) stack.pop();
			continue;
		}
		const selfClose = part.endsWith('/>');
		const inner = part.slice(1, selfClose ? -2 : -1).trim();
		const space = inner.search(/\s/);
		const tag = (space === -1 ? inner : inner.slice(0, space)).toLowerCase();
		const attrs = space === -1 ? {} : parseAttrs(inner.slice(space + 1));
		const node: HtmlNode = { tag, attrs, children: [] };
		top.children.push(node);
		if (!selfClose && !VOID_TAGS.has(tag)) stack.push(node);
	}
	return root;
}

export function nodeText(node: HtmlNode | string): string {
	if (typeof node === 'string') return node;
	return node.children.map(nodeText).join('');
}

export function hasClass(node: HtmlNode, name: string): boolean {
	return (node.attrs.class ?? '').split(/\s+/).includes(name);
}

function matchesSimple(node: HtmlNode, selector: string): boolean {
	const trimmed = selector.trim();
	const attrMatch = /^([a-z0-9-]*)?\[([a-z0-9_-]+)(?:=["']?([^"'\]]+)["']?)?\]$/i.exec(trimmed);
	if (attrMatch) {
		const [, tag, attr, val] = attrMatch;
		if (tag && node.tag !== tag.toLowerCase()) return false;
		if (!(attr.toLowerCase() in node.attrs)) return false;
		return val === undefined ? true : node.attrs[attr.toLowerCase()] === val;
	}
	if (trimmed.startsWith('.')) return hasClass(node, trimmed.slice(1));
	return node.tag === trimmed.toLowerCase();
}

export function queryAll(root: HtmlNode, selector: string): HtmlNode[] {
	const results: HtmlNode[] = [];
	const visit = (node: HtmlNode): void => {
		for (const child of node.children) {
			if (typeof child === 'string') continue;
			if (matchesSimple(child, selector)) results.push(child);
			visit(child);
		}
	};
	visit(root);
	return results;
}

export function queryOne(root: HtmlNode, selector: string): HtmlNode | null {
	return queryAll(root, selector)[0] ?? null;
}
