import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse, type AST } from 'svelte/compiler';
import { literal, readsIdentifier, reference, walk } from './uiWiringSourceAst';
import type { EachAliasBinding } from './uiWiringSource.types';

const BINDABLE_ATTR_RE =
	/^(?:class|href|disabled|title|type|value|src|alt|id|name|placeholder|target|rel|data-[a-z0-9_-]+|aria-[a-z0-9_-]+)$/i;
const NON_CONTENT_ATTR_PROPS =
	/^(?:href|url|variant|tone|size|ariaLabel|aria-label|disabled|busy|loading|selected|checked|active|open|expanded|pressed)$/i;

export function formatSafeComponentHrefRule(prop: string): string {
	return (
		`for a component with planned prop "${prop}", either guard the link with: ` +
		`{#if typeof ${prop} === 'string' && ${prop}.startsWith('https://')}<a href={${prop}} target="_blank" rel="noopener noreferrer">...</a>{:else if typeof ${prop} === 'string' && ${prop}.startsWith('/') && !${prop}.startsWith('//') && !${prop}.startsWith('/\\\\')}<a href={${prop}}>...</a>{/if} ` +
		`(internal "/..." links stay in the same tab without target; only "https://" uses target="_blank" rel="noopener noreferrer"; javascript:, data:, http:, "//" and "/\\" are refused), ` +
		`or pass "${prop}" unchanged (href={${prop}}), an #each loop item's .href (href={action.href}), or an indexed planned array item (href={actions[0]?.href}) to a locked child component whose source proves that safe guard`
	);
}

/** True when an `href` attribute is literally empty (`""`, `null`, or `undefined`) — no link. */
export function isHarmlessEmptyHrefAttr(attr: AST.Attribute): boolean {
	if (Array.isArray(attr.value) && attr.value.length === 0) return true;
	if (Array.isArray(attr.value) && attr.value.length === 1 && attr.value[0]?.type === 'Text') {
		return attr.value[0].data === '';
	}
	if (Array.isArray(attr.value) && attr.value.length !== 1) return false;
	const val = Array.isArray(attr.value) ? attr.value[0] : attr.value;
	if (!val || val === true || val.type !== 'ExpressionTag') return false;
	const expr = val.expression as unknown as Record<string, unknown> | undefined;
	if (!expr) return false;
	if (expr.type === 'Literal') return expr.value === null || expr.value === '';
	if (expr.type === 'Identifier') return expr.name === 'undefined';
	if (expr.type === 'TemplateLiteral') {
		const exprs = Array.isArray(expr.expressions) ? expr.expressions : [];
		const quasis = Array.isArray(expr.quasis) ? (expr.quasis as Array<{ value?: { raw?: string } }>) : [];
		return exprs.length === 0 && quasis.every((q) => (q.value?.raw ?? '') === '');
	}
	return false;
}

/**
 * Return the planned root field name when `attr` passes a planned href unchanged to a child:
 * - `href={prop}` where `prop` is in `expectedFields` (or destructured `{ href }` from an `#each` over a planned field)
 * - `href={row.href}` / `href={row?.href}` where `row` is an `#each` loop variable over a planned field (incl. `.slice(...)` & keyed)
 * - `href={list[0].href}` / `href={list[0]?.href}` / `href={list?.[0]?.href}` where `list` is in `expectedFields`.
 * Returns `undefined` for any modified/concatenated expression or non-planned root.
 */
export function extractUnchangedPlannedHrefField(
	attr: AST.Attribute,
	expectedFields: ReadonlySet<string>,
	eachAliases?: ReadonlyMap<string, EachAliasBinding>
): string | undefined {
	if (Array.isArray(attr.value) && attr.value.length !== 1) return undefined;
	const val = Array.isArray(attr.value) ? attr.value[0] : attr.value;
	if (!val || val === true || val.type !== 'ExpressionTag') return undefined;
	const unwrapChain = (n: unknown): Record<string, unknown> | undefined => {
		let cur = n as Record<string, unknown> | undefined;
		while (cur?.type === 'ChainExpression') cur = cur.expression as Record<string, unknown> | undefined;
		return cur;
	};
	const expr = unwrapChain(val.expression);
	if (!expr) return undefined;
	if (expr.type === 'Identifier' && typeof expr.name === 'string') {
		if (expectedFields.has(expr.name)) return expr.name;
		const aliased = eachAliases?.get(expr.name);
		if (aliased && expectedFields.has(aliased.root) && aliased.path[aliased.path.length - 1] === 'href') {
			return aliased.root;
		}
		return undefined;
	}
	const prop = expr.property as Record<string, unknown> | undefined;
	if (expr.type === 'MemberExpression' && expr.computed === false && prop?.type === 'Identifier' && prop.name === 'href') {
		const obj = unwrapChain(expr.object);
		if (obj?.type === 'Identifier' && typeof obj.name === 'string') {
			const aliased = eachAliases?.get(obj.name);
			return aliased && expectedFields.has(aliased.root) ? aliased.root : undefined;
		}
		if (obj?.type === 'MemberExpression' && obj.computed === true) {
			const idx = obj.property as Record<string, unknown> | undefined;
			const arr = unwrapChain(obj.object);
			if (
				idx?.type === 'Literal' &&
				typeof idx.value === 'number' &&
				Number.isInteger(idx.value) &&
				idx.value >= 0 &&
				arr?.type === 'Identifier' &&
				typeof arr.name === 'string' &&
				expectedFields.has(arr.name)
			) {
				return arr.name;
			}
		}
	}
	return undefined;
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
