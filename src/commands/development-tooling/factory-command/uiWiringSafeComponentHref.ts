import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse, type AST } from 'svelte/compiler';
import { literal, readsIdentifier, reference, walk } from './uiWiringSourceAst';

const BINDABLE_ATTR_RE =
	/^(?:class|href|disabled|title|type|value|src|alt|id|name|placeholder|target|rel|data-[a-z0-9_-]+|aria-[a-z0-9_-]+)$/i;
const NON_CONTENT_ATTR_PROPS =
	/^(?:href|url|variant|tone|size|ariaLabel|aria-label|disabled|busy|loading|selected|checked|active|open|expanded|pressed)$/i;

export function formatSafeComponentHrefRule(prop: string): string {
	return (
		`for a component with planned prop "${prop}", either guard the link with: ` +
		`{#if typeof ${prop} === 'string' && (${prop}.startsWith('https://') || (${prop}.startsWith('/') && !${prop}.startsWith('//') && !${prop}.startsWith('/\\\\')))}<a href={${prop}} target="_blank" rel="noopener noreferrer">...</a>{/if} ` +
		`(javascript:, data:, http:, "//" and "/\\" are refused), or pass "${prop}" unchanged (href={${prop}}) to a locked child component whose source proves that safe guard`
	);
}

function isStartsWithCall(node: unknown, prop: string): string | null {
	if (!node || typeof node !== 'object') return null;
	const n = node as Record<string, unknown>;
	if (n.type !== 'CallExpression') return null;
	const callee = n.callee as Record<string, unknown> | undefined;
	if (callee?.type !== 'MemberExpression' || callee.computed) return null;
	const obj = callee.object as Record<string, unknown> | undefined;
	const method = callee.property as Record<string, unknown> | undefined;
	if (obj?.type !== 'Identifier' || obj.name !== prop) return null;
	if (method?.type !== 'Identifier' || method.name !== 'startsWith') return null;
	const args = Array.isArray(n.arguments) ? (n.arguments as Array<Record<string, unknown>>) : [];
	if (args.length !== 1 || args[0]?.type !== 'Literal' || typeof args[0].value !== 'string') return null;
	return args[0].value;
}

function isNegatedStartsWith(node: unknown, prop: string): string | null {
	if (!node || typeof node !== 'object') return null;
	const n = node as Record<string, unknown>;
	if (n.type !== 'UnaryExpression' || n.operator !== '!') return null;
	return isStartsWithCall(n.argument, prop);
}

function flattenAnd(node: unknown, out: unknown[]): void {
	if (!node || typeof node !== 'object') return;
	const n = node as Record<string, unknown>;
	if (n.type === 'LogicalExpression' && n.operator === '&&') {
		flattenAnd(n.left, out);
		flattenAnd(n.right, out);
		return;
	}
	out.push(node);
}

/**
 * Real boolean implication check for an `{#if ...}` href guard:
 * - `||` is safe iff BOTH sides prove safe.
 * - `&&` is safe iff ANY conjunct proves safe, OR the conjuncts together contain
 *   `prop.startsWith('/')`, `!prop.startsWith('//')`, and `!prop.startsWith('/\\')`.
 * - Base case: `prop.startsWith('https://')`.
 * - Negations of anything else (e.g. `!(!prop.startsWith(...))`) and all unknown expressions are refused.
 */
export function isSafeHrefGuardExpr(test: unknown, prop: string): boolean {
	if (!test || typeof test !== 'object') return false;
	const n = test as Record<string, unknown>;
	if (isStartsWithCall(n, prop) === 'https://') return true;
	if (n.type === 'LogicalExpression' && n.operator === '||') {
		return isSafeHrefGuardExpr(n.left, prop) && isSafeHrefGuardExpr(n.right, prop);
	}
	if (n.type === 'LogicalExpression' && n.operator === '&&') {
		const conjuncts: unknown[] = [];
		flattenAnd(n, conjuncts);
		if (conjuncts.some((c) => isSafeHrefGuardExpr(c, prop))) return true;
		const hasSlash = conjuncts.some((c) => isStartsWithCall(c, prop) === '/');
		const blocksDoubleSlash = conjuncts.some((c) => isNegatedStartsWith(c, prop) === '//');
		const blocksSlashBackslash = conjuncts.some((c) => isNegatedStartsWith(c, prop) === '/\\');
		return hasSlash && blocksDoubleSlash && blocksSlashBackslash;
	}
	return false;
}

/** Collect every `<a href={prop}>` inside the consequent (never `{:else}`) of a safe allow-list `{#if}` block and its safe `startsWith` guard calls. */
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
		// Only walk `consequent` (never `alternate` / `{:else}`).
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

/**
 * Verify that a locked child component source safely guards every `<a href={...}>`
 * referencing `propName` (default `'href'`), with at least one guarded anchor, none outside,
 * and safe `rel` on any `target="_blank"`.
 */
export function childSourceSafelyGuardsHrefProp(childSource: string, propName = 'href'): boolean {
	try {
		const doc = parse(childSource, { modern: true });
		const { anchors: safeAnchors } = collectSafeGuardedHrefAnchors(doc.fragment, new Set([propName]));
		let totalHrefAnchors = 0;
		let unsafe = false;
		walk(doc.fragment, (n) => {
			if (n.type !== 'RegularElement' || n.name !== 'a') return;
			const attrs = Array.isArray(n.attributes) ? (n.attributes as AST.Attribute[]) : [];
			const hrefAttr = attrs.find((a) => a.type === 'Attribute' && a.name === 'href');
			if (!hrefAttr) return;
			const ref = reference(hrefAttr);
			if (ref !== propName && !readsIdentifier(hrefAttr.value, propName)) return;
			totalHrefAnchors += 1;
			if (!safeAnchors.has(n) || !hasSafeBlankRel(attrs)) unsafe = true;
		});
		return totalHrefAnchors > 0 && !unsafe;
	} catch {
		return false;
	}
}

/** Load locked/reused Svelte child sources from an explicit map and/or disk under `roots`. */
export function resolveLockedChildSources(
	reusedPaths?: ReadonlySet<string>,
	explicit?: ReadonlyMap<string, string>,
	roots: string | readonly string[] = process.cwd()
): Map<string, string> {
	const out = new Map<string, string>();
	if (explicit) for (const [p, src] of explicit) out.set(p, src);
	const rootList = typeof roots === 'string' ? [roots] : roots;
	for (const p of reusedPaths ?? []) {
		if (out.has(p) || !p.endsWith('.svelte')) continue;
		for (const root of rootList) {
			if (!root) continue;
			const full = resolve(root, p);
			if (!existsSync(full)) continue;
			try {
				out.set(p, readFileSync(full, 'utf8'));
				break;
			} catch {
				// Unreadable file fails closed (not treated as guarded).
			}
		}
	}
	return out;
}

/**
 * Mark non-content component props (href/url, variant/tone/size, ariaLabel, disabled/busy flags)
 * bound to real attributes as wired. Only applies to `plan.kind === 'component'`;
 * visible content props (label, title, text, question, etc.) and all page props must remain visible text.
 */
export function recordAttributeBoundFields(
	node: AST.RegularElement,
	expectedFields: ReadonlySet<string>,
	seen: Set<string>,
	planKind?: string,
	statePropOrigin?: ReadonlyMap<string, string>,
	derivedPropOrigins?: ReadonlyMap<string, ReadonlySet<string>>
): void {
	if (planKind !== 'component') return;
	const isHiddenHelper = node.attributes.some((a) => a.type === 'Attribute' && a.name === 'hidden');
	if (isHiddenHelper) return;
	const markIfAllowed = (name: string) => {
		if (NON_CONTENT_ATTR_PROPS.test(name) && expectedFields.has(name)) seen.add('field ' + name);
	};
	for (const attr of node.attributes) {
		if (attr.type === 'Attribute' && BINDABLE_ATTR_RE.test(attr.name)) {
			walk(attr.value, (n) => {
				if (n.type !== 'Identifier' || typeof n.name !== 'string') return;
				markIfAllowed(n.name);
				const stOrigin = statePropOrigin?.get(n.name);
				if (stOrigin) markIfAllowed(stOrigin);
				for (const dOrigin of derivedPropOrigins?.get(n.name) ?? []) markIfAllowed(dOrigin);
			});
		} else if (attr.type === 'ClassDirective') {
			walk(attr.expression, (n) => {
				if (n.type !== 'Identifier' || typeof n.name !== 'string') return;
				markIfAllowed(n.name);
			});
		}
	}
}
