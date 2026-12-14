import type { AST } from 'svelte/compiler';
import { literal, reference, walk } from './uiWiringSourceAst';

const FORBIDDEN_SCHEME_RE = /^(?:http:|http:\/\/|javascript:|data:|vbscript:|blob:)/i;
const BINDABLE_ATTR_RE = /^(?:class|href|disabled|title|type|value|src|alt|id|name|placeholder|target|rel|data-[a-z0-9_-]+|aria-[a-z0-9_-]+)$/i;

export function formatSafeComponentHrefRule(prop: string): string {
	return (
		`for a component with planned prop "${prop}", guard the link with: ` +
		`{#if typeof ${prop} === 'string' && (${prop}.startsWith('https://') || (${prop}.startsWith('/') && !${prop}.startsWith('//')))}<a href={${prop}} target="_blank" rel="noopener noreferrer">...</a>{/if} ` +
		`(javascript:, data:, http: and "//" are refused)`
	);
}

function isStartsWithCall(node: Record<string, unknown>, prop: string): string | null {
	if (node.type !== 'CallExpression') return null;
	const callee = node.callee as Record<string, unknown> | undefined;
	if (callee?.type !== 'MemberExpression' || callee.computed) return null;
	const obj = callee.object as Record<string, unknown> | undefined;
	const method = callee.property as Record<string, unknown> | undefined;
	if (obj?.type !== 'Identifier' || obj.name !== prop) return null;
	if (method?.type !== 'Identifier' || method.name !== 'startsWith') return null;
	const args = Array.isArray(node.arguments) ? (node.arguments as Array<Record<string, unknown>>) : [];
	if (args.length !== 1 || args[0]?.type !== 'Literal' || typeof args[0].value !== 'string') return null;
	return args[0].value;
}

/**
 * Verify that an `{#if ...}` test strictly guards `prop` against an allow-list:
 * `https://` and/or single-slash relative `/` (with explicit `!prop.startsWith('//')`).
 * Refuses `http:`, `javascript:`, `data:`, `//`, or bare truthiness checks.
 */
export function isSafeHrefGuardExpr(test: unknown, prop: string): boolean {
	if (!test || typeof test !== 'object') return false;
	let allowsHttps = false;
	let allowsSlash = false;
	let blocksDoubleSlash = false;
	let allowsForbidden = false;

	const inspect = (node: unknown, negated: boolean): void => {
		if (!node || typeof node !== 'object') return;
		if (Array.isArray(node)) {
			for (const item of node) inspect(item, negated);
			return;
		}
		const n = node as Record<string, unknown>;
		if (n.type === 'UnaryExpression' && n.operator === '!') {
			inspect(n.argument, !negated);
			return;
		}
		const sw = isStartsWithCall(n, prop);
		if (sw !== null) {
			if (negated) {
				if (sw === '//') blocksDoubleSlash = true;
			} else if (sw === 'https://') {
				allowsHttps = true;
			} else if (sw === '/') {
				allowsSlash = true;
			} else if (sw === '//' || FORBIDDEN_SCHEME_RE.test(sw)) {
				allowsForbidden = true;
			}
			return;
		}
		if (n.type === 'Literal' && typeof n.value === 'string' && !negated && FORBIDDEN_SCHEME_RE.test(n.value)) {
			allowsForbidden = true;
		}
		for (const [k, v] of Object.entries(n)) {
			if (!['loc', 'start', 'end', 'metadata', 'parent'].includes(k)) inspect(v, negated);
		}
	};

	inspect(test, false);
	if (allowsForbidden) return false;
	if (allowsSlash && !blocksDoubleSlash) return false;
	return allowsHttps || (allowsSlash && blocksDoubleSlash);
}

/** Collect every `<a href={prop}>` inside a safe allow-list `{#if}` block and its safe `startsWith` guard calls. */
export function collectSafeGuardedHrefAnchors(
	fragment: AST.Fragment,
	allowedProps: ReadonlySet<string>
): { anchors: Set<object>; safeGuardCalls: Set<object> } {
	const anchors = new Set<object>();
	const safeGuardCalls = new Set<object>();
	if (!allowedProps.size) return { anchors, safeGuardCalls };
	walk(fragment, (node) => {
		if (node.type !== 'IfBlock') return;
		const matchedProps = [...allowedProps].filter((p) => isSafeHrefGuardExpr(node.test, p));
		if (!matchedProps.length) return;
		walk(node.test, (t) => {
			if (t.type === 'CallExpression' && matchedProps.some((p) => isStartsWithCall(t, p) !== null)) {
				safeGuardCalls.add(t);
			}
		});
		walk(node.consequent, (inner) => {
			if (inner.type !== 'RegularElement' || inner.name !== 'a') return;
			const attrs = Array.isArray(inner.attributes) ? (inner.attributes as AST.Attribute[]) : [];
			const hrefAttr = attrs.find((a) => a.type === 'Attribute' && a.name === 'href');
			if (!hrefAttr) return;
			const ref = reference(hrefAttr);
			if (ref && matchedProps.includes(ref)) anchors.add(inner);
		});
	});
	return { anchors, safeGuardCalls };
}

/** Check whether `target="_blank"` is paired with `rel` containing both `noopener` and `noreferrer`. */
export function hasSafeBlankRel(attrs: readonly AST.Attribute[]): boolean {
	if (literal(attrs.find((a) => a.name === 'target')) !== '_blank') return true;
	const tokens = literal(attrs.find((a) => a.name === 'rel')).split(/\s+/).filter(Boolean);
	return tokens.includes('noopener') && tokens.includes('noreferrer');
}

/** Mark planned field props bound to real attributes (class, data-*, href, aria-*, disabled, etc.) as wired. */
export function recordAttributeBoundFields(
	node: AST.RegularElement,
	expectedFields: ReadonlySet<string>,
	seen: Set<string>,
	statePropOrigin?: ReadonlyMap<string, string>,
	derivedPropOrigins?: ReadonlyMap<string, ReadonlySet<string>>
): void {
	const isHiddenHelper = node.attributes.some((a) => a.type === 'Attribute' && a.name === 'hidden');
	if (isHiddenHelper) return;
	for (const attr of node.attributes) {
		if (attr.type === 'Attribute' && BINDABLE_ATTR_RE.test(attr.name)) {
			walk(attr.value, (n) => {
				if (n.type !== 'Identifier' || typeof n.name !== 'string') return;
				if (expectedFields.has(n.name)) seen.add('field ' + n.name);
				const stOrigin = statePropOrigin?.get(n.name);
				if (stOrigin && expectedFields.has(stOrigin)) seen.add('field ' + stOrigin);
				for (const dOrigin of derivedPropOrigins?.get(n.name) ?? []) {
					if (expectedFields.has(dOrigin)) seen.add('field ' + dOrigin);
				}
			});
		} else if (attr.type === 'ClassDirective') {
			walk(attr.expression, (n) => {
				if (n.type !== 'Identifier' || typeof n.name !== 'string') return;
				if (expectedFields.has(n.name)) seen.add('field ' + n.name);
			});
		}
	}
}
