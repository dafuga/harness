// @harness-uid u_kw7hf3onif
import type { Node, Property } from 'estree';
import { parse, type AST } from 'svelte/compiler';
import { z } from 'zod';
import { uiNavigation, type UiNavigation } from './factoryRunUiNavigation';

const file = z.strictObject({
	path: z.string().min(1),
	content: z
		.string()
		.min(1)
		.max(1024 * 1024)
});
const candidate = z.strictObject({ files: z.array(file).min(1).max(100) });
const indirect = new Set([
	'SpreadAttribute',
	'UseDirective',
	'HtmlTag',
	'SvelteElement',
	'SvelteWindow',
	'SvelteDocument',
	'SvelteBody',
	'ImportExpression'
]);
const redirect = new Set(['base', 'form', 'iframe', 'object', 'embed', 'meta', 'area', 'script']);
const reserved = new Set([
	'action',
	'formaction',
	'ping',
	'xlink:href',
	'download',
	'srcdoc',
	'http-equiv'
]);
const browser = new Set([
	'location',
	'history',
	'window',
	'document',
	'globalThis',
	'parent',
	'top',
	'self'
]);
const routing = new Set(['goto', 'navigate', 'pushState', 'replaceState', 'open', 'redirect']);

const refusal = Symbol('navigation refusal');
function invalid(reason = 'unsupported syntax'): never {
	throw Object.assign(new Error('Unapproved component navigation (' + reason + ').'), {
		code: 'PART_REVIEW_FAILED',
		[refusal]: reason
	});
}

function one(attribute: AST.Attribute) {
	const value = attribute.value;
	if (value === true) return undefined;
	if (!Array.isArray(value)) return value;
	return value.length === 1 ? value[0] : undefined;
}

function literal(attribute: AST.Attribute) {
	const part = one(attribute);
	if (part?.type === 'Text') return part.data;
	if (
		part?.type === 'ExpressionTag' &&
		part.expression.type === 'Literal' &&
		typeof part.expression.value === 'string'
	)
		return part.expression.value;
	return invalid('dynamic link value');
}

function attribute(element: AST.RegularElement, name: string) {
	const matches = element.attributes.filter(
		(a): a is AST.Attribute => a.type === 'Attribute' && a.name.toLowerCase() === name
	);
	if (matches.length > 1) invalid();
	return matches[0];
}

function labelText(fragment: AST.Fragment): string {
	return fragment.nodes
		.map((node) => {
			if (node.type === 'Text') return node.data;
			if (node.type === 'Comment') return '';
			if (node.type !== 'RegularElement') return invalid();
			const hidden = attribute(node, 'aria-hidden');
			if (hidden && literal(hidden) === 'true') return '';
			return labelText(node.fragment);
		})
		.join('');
}

function link(element: AST.RegularElement, row: UiNavigation[number]) {
	const href = attribute(element, 'href');
	if (!href) invalid();
	const destination = literal(href);
	const aria = attribute(element, 'aria-label');
	const label = labelText(element.fragment).trim().replace(/\s+/g, ' ');
	if (aria && literal(aria) !== label) invalid();
	if (!row.links.some((l) => l.href === destination)) invalid('unknown destination');
	if (!row.links.some((l) => l.href === destination && l.label === label))
		invalid('link label mismatch');
}

// The pinned contract grants no callbacks. An event must never override a verified destination.
function checkAttribute(a: AST.RegularElement['attributes'][number]) {
	if (a.type === 'OnDirective') invalid('unverified callback');
	if (a.type !== 'Attribute') return;
	const name = a.name.toLowerCase();
	if (reserved.has(name)) invalid('unverified action');
	if (name.startsWith('on')) invalid('unverified callback');
}

function element(node: AST.RegularElement, row: UiNavigation[number]) {
	const tag = node.name.toLowerCase();
	if (redirect.has(tag)) invalid();
	if (tag === 'a') link(node, row);
	else if (attribute(node, 'href')) invalid();
	for (const a of node.attributes) checkAttribute(a);
}

function storedLink(node: Property, row: UiNavigation[number]) {
	const key = node.key;
	const isHref =
		(key.type === 'Identifier' && key.name === 'href') ||
		(key.type === 'Literal' && key.value === 'href');
	if (!isHref) return;
	const href = node.value.type === 'Literal' ? node.value.value : undefined;
	if (!row.links.some((link) => link.href === href)) invalid('unknown stored destination');
}

function scriptNode(node: Node, row: UiNavigation[number]) {
	if (node.type === 'Identifier' && browser.has(node.name)) invalid();
	if (
		node.type === 'CallExpression' &&
		node.callee.type === 'Identifier' &&
		routing.has(node.callee.name)
	)
		invalid();
	if (node.type === 'Property') storedLink(node, row);
}

function inspect(node: AST.TemplateNode | Node, row: UiNavigation[number]) {
	if (indirect.has(node.type)) invalid();
	if (node.type === 'RegularElement') element(node, row);
	if (node.type === 'BindDirective' && node.name.toLowerCase() === 'href') invalid();
	if (
		node.type === 'Component' &&
		node.attributes.some((a) => a.type === 'Attribute' && a.name.toLowerCase() === 'href')
	)
		invalid();
	scriptNode(node as Node, row);
}

function skipChild(node: object, key: string) {
	if (['loc', 'metadata', 'comments'].includes(key)) return true;
	if (!('type' in node) || !('computed' in node) || node.computed) return false;
	return (
		(node.type === 'MemberExpression' && key === 'property') ||
		(node.type === 'Property' && key === 'key')
	);
}

// Inspect Svelte syntax and its embedded expressions without importing or executing a target.
function visit(input: unknown, row: UiNavigation[number]) {
	if (!input || typeof input !== 'object') return;
	if ('type' in input) {
		if (typeof input.type === 'string' && input.type.startsWith('TS') && !('expression' in input))
			return;
		inspect(input as AST.TemplateNode | Node, row);
	}
	for (const [key, child] of Object.entries(input)) if (!skipChild(input, key)) visit(child, row);
}

const reasons = new WeakMap<Error, { stage: 'navigation'; path: string; reason: string }>();
export function navigationCandidateReason(error: unknown) {
	return error instanceof Error ? reasons.get(error) : undefined;
}
export function assertUiNavigation(navigation: unknown, code: unknown): void {
	let verified: string | undefined;
	try {
		const rows = new Map(uiNavigation.parse(navigation).map((r) => [r.path, r]));
		const { files } = candidate.parse(JSON.parse(z.string().parse(code)));
		if (new Set(files.map((f) => f.path)).size !== files.length) invalid();
		for (const { path, content } of files) {
			verified = rows.get(path)?.path;
			const row = rows.get(path) ?? { path, links: [], callbacks: [], shellControls: [] };
			const root = parse(content, { modern: true });
			if (root.module) invalid();
			visit(root.instance?.content, row);
			visit(root.fragment, row);
		}
	} catch (error) {
		failNavigation(error, verified);
	}
}

function failNavigation(error: unknown, verified?: string): never {
	if (error instanceof Error && refusal in error) {
		const reason = error[refusal];
		if (verified && typeof reason === 'string' && reason !== 'unsupported syntax')
			reasons.set(error, { stage: 'navigation', path: verified, reason });
		throw error;
	}
	invalid();
}
