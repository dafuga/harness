import type { AST } from 'svelte/compiler';

export function attrLiteral(el: AST.RegularElement, name: string): string {
	const attr = el.attributes.find((a): a is AST.Attribute => a.type === 'Attribute' && a.name === name);
	if (!attr || !Array.isArray(attr.value) || attr.value.length !== 1 || attr.value[0].type !== 'Text') return '';
	return attr.value[0].data;
}

export function walkAst(value: unknown, visit: (node: Record<string, unknown>) => void): void {
	if (!value || typeof value !== 'object') return;
	if (Array.isArray(value)) {
		for (const item of value) walkAst(item, visit);
		return;
	}
	const node = value as Record<string, unknown>;
	visit(node);
	for (const [k, v] of Object.entries(node)) {
		if (!['loc', 'metadata', 'parent'].includes(k)) walkAst(v, visit);
	}
}

function exprReadsProp(
	value: unknown,
	prop: string,
	derivedPropOrigins?: ReadonlyMap<string, ReadonlySet<string>>,
	statePropOrigin?: ReadonlyMap<string, string>
): boolean {
	let found = false;
	walkAst(value, (n) => {
		if (n.type !== 'Identifier' || typeof n.name !== 'string') return;
		if (
			n.name === prop ||
			statePropOrigin?.get(n.name) === prop ||
			Boolean(derivedPropOrigins?.get(n.name)?.has(prop))
		) {
			found = true;
		}
	});
	return found;
}

const FLAG_FIELD_NAMES = new Set(['loading', 'sampleMode', 'disabled', 'offline']);

function isDynamicAttr(el: AST.RegularElement, name: string): boolean {
	const attr = el.attributes.find((a): a is AST.Attribute => a.type === 'Attribute' && a.name === name);
	if (!attr) return false;
	return !(Array.isArray(attr.value) && attr.value.length === 1 && attr.value[0].type === 'Text');
}

function matchesAttributeSelectors(el: AST.RegularElement, tail: string): boolean {
	const attrMatches = [...tail.matchAll(/\[([A-Za-z0-9_:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\]]+)))?\]/g)];
	for (const m of attrMatches) {
		const name = m[1];
		const expected = m[2] ?? m[3] ?? m[4]?.trim();
		if (expected !== undefined) {
			if (!isDynamicAttr(el, name) && attrLiteral(el, name) !== expected) return false;
		} else if (!el.attributes.some((a) => a.type === 'Attribute' && a.name === name)) {
			return false;
		}
	}
	return true;
}

function isBooleanFlagInPlan(
	prop: string,
	path: string,
	states?: ReadonlyArray<{ notApplicable?: unknown; fixtureProps?: Record<string, Record<string, unknown>> }>
): boolean {
	if (states?.length) {
		let sawValue = false;
		let allBoolean = true;
		for (const st of states) {
			if (st.notApplicable || !st.fixtureProps) continue;
			const compProps = st.fixtureProps[path];
			if (!compProps || !(prop in compProps)) continue;
			const val = compProps[prop];
			if (val === null || val === undefined) continue;
			sawValue = true;
			if (typeof val !== 'boolean') {
				allBoolean = false;
				break;
			}
		}
		if (sawValue) return allBoolean;
	}
	return FLAG_FIELD_NAMES.has(prop);
}

function matchesTargetSelector(
	el: AST.RegularElement,
	selector: string,
	pos: { nthOfType: number; nthChild: number }
): boolean {
	const tail = selector.trim().split(/\s+/).pop() ?? '';
	if (!tail) return false;
	const withoutAttrs = tail.replace(/\[[^\]]*\]/g, '');
	const tagMatch = /^([a-z][a-z0-9-]*)/i.exec(withoutAttrs);
	if (tagMatch && el.name.toLowerCase() !== tagMatch[1].toLowerCase()) return false;
	const nthOfType = /:nth-of-type\((\d+)\)/i.exec(withoutAttrs);
	if (nthOfType && pos.nthOfType !== Number(nthOfType[1])) return false;
	const nthChild = /:nth-child\((\d+)\)/i.exec(withoutAttrs);
	if (nthChild && pos.nthChild !== Number(nthChild[1])) return false;
	const idMatch = /#([A-Za-z0-9_-]+)/.exec(withoutAttrs);
	const classMatches = [...withoutAttrs.matchAll(/\.([A-Za-z0-9_-]+)/g)].map((m) => m[1]);
	const hasAttrSelector = /\[[^\]]+\]/.test(tail);
	if (!idMatch && !classMatches.length && !hasAttrSelector) return false;
	if (idMatch && attrLiteral(el, 'id') !== idMatch[1]) return false;
	if (classMatches.length) {
		const classes = new Set(attrLiteral(el, 'class').split(/\s+/).filter(Boolean));
		if (classMatches.some((cls) => !classes.has(cls))) return false;
	}
	return matchesAttributeSelectors(el, tail);
}

function walkElementsWithPosition(
	fragment: AST.Fragment | undefined,
	visit: (el: AST.RegularElement, pos: { nthOfType: number; nthChild: number }) => void
): void {
	if (!fragment || !Array.isArray(fragment.nodes)) return;
	let childIdx = 0;
	const typeCounts = new Map<string, number>();
	for (const node of fragment.nodes as unknown as Array<Record<string, unknown>>) {
		if (node.type === 'RegularElement') {
			const el = node as unknown as AST.RegularElement;
			childIdx += 1;
			const tag = el.name.toLowerCase();
			const typeIdx = (typeCounts.get(tag) ?? 0) + 1;
			typeCounts.set(tag, typeIdx);
			visit(el, { nthOfType: typeIdx, nthChild: childIdx });
			walkElementsWithPosition(el.fragment, visit);
		} else {
			for (const key of ['body', 'consequent', 'alternate', 'fallback', 'fragment']) {
				const sub = node[key] as AST.Fragment | undefined;
				if (sub && typeof sub === 'object' && Array.isArray((sub as { nodes?: unknown }).nodes)) {
					walkElementsWithPosition(sub, visit);
				}
			}
		}
	}
}

function collectRenderedStaticText(fragment: AST.Fragment | undefined, out: string[]): void {
	if (!fragment || !Array.isArray(fragment.nodes)) return;
	for (const child of fragment.nodes as unknown as Array<Record<string, unknown>>) {
		if (child.type === 'Text' && typeof child.data === 'string' && child.data.trim()) {
			out.push(child.data.trim());
		} else if (child.type === 'RegularElement') {
			collectRenderedStaticText((child as unknown as AST.RegularElement).fragment, out);
		}
	}
}

/**
 * General code-part rule: an element targeted by a `kind: "field"` binding may not render
 * static literal text copied from the design without a dynamic `{...}` reference to its bound prop.
 */
export function checkBoundFieldLiterals(
	fragment: AST.Fragment,
	bindings: ReadonlyArray<{ kind: string; selector: string; component: string; prop: string }>,
	path: string,
	issues: string[],
	states?: ReadonlyArray<{ notApplicable?: unknown; fixtureProps?: Record<string, Record<string, unknown>> }>,
	derivedPropOrigins?: ReadonlyMap<string, ReadonlySet<string>>,
	statePropOrigin?: ReadonlyMap<string, string>
): void {
	const fieldBindings = bindings.filter(
		(b) => b.component === path && b.kind === 'field' && b.selector.trim() && !isBooleanFlagInPlan(b.prop, path, states)
	);
	if (!fieldBindings.length) return;
	const matchesByBinding = new Map<
		(typeof fieldBindings)[number],
		Array<{ staticText: string; hasDynamicProp: boolean; hasAnyDynamicExpr: boolean }>
	>();
	walkElementsWithPosition(fragment, (el, pos) => {
		for (const b of fieldBindings) {
			const selectors = b.selector.split(',').map((s) => s.trim()).filter(Boolean);
			if (!selectors.some((sel) => matchesTargetSelector(el, sel, pos))) continue;
			// Fixed action buttons (e.g. button[data-action="selectOther"] "Other / reply" or
			// button[data-action="confirmSubmit"] "Confirm") inside a compound field selector carry
			// fixed UI labels rather than the bound data field; radio/option buttons stay checked.
			if (
				el.name.toLowerCase() === 'button' &&
				attrLiteral(el, 'data-action') !== '' &&
				attrLiteral(el, 'data-field') !== b.prop &&
				attrLiteral(el, 'role') !== 'radio'
			) {
				continue;
			}
			const staticTexts: string[] = [];
			collectRenderedStaticText(el.fragment, staticTexts);
			let hasDynamicProp = false;
			let hasAnyDynamicExpr = false;
			walkAst(el, (child) => {
				if (child.type === 'ExpressionTag') {
					hasAnyDynamicExpr = true;
					if (exprReadsProp(child.expression, b.prop, derivedPropOrigins, statePropOrigin)) hasDynamicProp = true;
				} else if (
					(child.type === 'EachBlock' && exprReadsProp(child.expression, b.prop, derivedPropOrigins, statePropOrigin)) ||
					(child.type === 'IfBlock' && exprReadsProp(child.test, b.prop, derivedPropOrigins, statePropOrigin))
				) {
					hasDynamicProp = true;
				}
			});
			const list = matchesByBinding.get(b) ?? [];
			list.push({ staticText: staticTexts[0] ?? '', hasDynamicProp, hasAnyDynamicExpr });
			matchesByBinding.set(b, list);
		}
	});
	for (const [b, matches] of matchesByBinding) {
		const boundElsewhere = matches.some((m) => m.hasDynamicProp);
		for (const m of matches) {
			if (!m.staticText || m.hasDynamicProp || (boundElsewhere && m.hasAnyDynamicExpr)) continue;
			issues.push(
				`Bound field "${b.prop}" (${b.selector}) renders static literal text ("${m.staticText.slice(0, 30)}") instead of dynamic data from {${b.prop}}`
			);
		}
	}
}
