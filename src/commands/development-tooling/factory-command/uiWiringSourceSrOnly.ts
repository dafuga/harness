// @harness-uid u_kw7hf3onif
import type { AST } from 'svelte/compiler';
import { walk } from './uiWiringSourceAst';

const TECHNICAL_PROP_RE = /^(?:now|view|referenceDate|blocks|timeZone|pendingAnswer|cardPhases|unreadable|sampleMode|focusFreeText|selected|disabled|phase|unsavedChanges|pendingDiscard)$/;
const TECHNICAL_SR_ONLY_EXPR_RE =
	/^(?:[A-Za-z_$][\w$]*\.(?:topPct|heightPct|length|dayIndex|lane|lanes|id|key)|referenceDate|view|timeZone|now|blocks|[A-Za-z_$][\w$]*At)$/;
const RAW_NUM_OR_ISO_RE = /^(?:\d+(?:\.\d+)?%?|\d{4}-\d{2}-\d{2}(?:T[\d:.+-]+Z?)?)$/;

function isSrOnlyOrAriaHidden(node: AST.RegularElement): boolean {
	for (const attr of node.attributes) {
		if (attr.type !== 'Attribute') continue;
		const chunks = Array.isArray(attr.value) ? attr.value : [];
		const text = chunks.map((c) => (c.type === 'Text' ? String(c.data ?? '') : '')).join(' ');
		if (attr.name === 'class' && /\bsr-only\b/.test(text)) return true;
		if (attr.name === 'aria-hidden' && text.trim().toLowerCase() === 'true') return true;
	}
	return false;
}

function exprText(expr: Record<string, unknown>, source: string): string {
	const start = typeof expr.start === 'number' ? expr.start : -1;
	const end = typeof expr.end === 'number' ? expr.end : -1;
	return start >= 0 && end > start ? source.slice(start, end).trim() : '';
}

/** Refuse sr-only / aria-hidden elements whose content is only a raw number, ISO date, or internal key. */
export function checkSrOnlyTechnicalText(
	node: AST.RegularElement,
	source: string,
	issues: string[]
): void {
	if (!isSrOnlyOrAriaHidden(node)) return;
	const nodes = node.fragment?.nodes ?? [];
	if (!nodes.length) return;
	let hasHumanText = false;
	const badExprs: string[] = [];
	for (const child of nodes) {
		if (child.type === 'Text') {
			const t = String(child.data ?? '').trim();
			if (!t) continue;
			if (RAW_NUM_OR_ISO_RE.test(t)) badExprs.push(t);
			else hasHumanText = true;
		} else if (child.type === 'ExpressionTag' && child.expression) {
			const raw = exprText(child.expression as unknown as Record<string, unknown>, source);
			if (TECHNICAL_SR_ONLY_EXPR_RE.test(raw)) badExprs.push(raw);
			else if (raw) hasHumanText = true;
		}
	}
	if (!hasHumanText && badExprs.length > 0) {
		issues.push(
			`Technical value in sr-only/aria-hidden element (${badExprs.join(', ')}); screen readers must not read raw numbers, ISO dates, or internal keys — use position/style/attribute bindings or a human aria-label instead`
		);
	}
}

/** Collect technical/geometry/control props genuinely referenced in template expressions or derived/state origins. */
export function collectUsedTechnicalProps(
	fragment: AST.Fragment,
	statePropOrigin: ReadonlyMap<string, string>,
	derivedPropOrigins: ReadonlyMap<string, ReadonlySet<string>>,
	expected: ReadonlySet<string>,
	seen: Set<string>
): void {
	for (const origin of statePropOrigin.values()) {
		if (TECHNICAL_PROP_RE.test(origin) && expected.has('field ' + origin)) seen.add('field ' + origin);
	}
	for (const origins of derivedPropOrigins.values()) {
		for (const origin of origins) {
			if (TECHNICAL_PROP_RE.test(origin) && expected.has('field ' + origin)) seen.add('field ' + origin);
		}
	}
	walk(fragment, (n) => {
		if (n.type === 'Identifier' && typeof n.name === 'string' && TECHNICAL_PROP_RE.test(n.name)) {
			if (expected.has('field ' + n.name)) seen.add('field ' + n.name);
		}
	});
}
