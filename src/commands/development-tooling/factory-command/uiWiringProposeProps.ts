import { toCamelCase, toPascalCase } from '../../../core/case';
import { SVELTE_PATH_RE, toSveltePath } from './uiWiringGuard';

const forbiddenProps = new Set(['constructor', 'prototype', '__proto__']);
const maxPropLength = 72;
const PROP_FALLBACK: Record<'action' | 'field' | 'route', string> = {
	action: 'onAction',
	field: 'value',
	route: 'goRoute'
};
const SELECTOR_TAG_RE = /^(?:button|textarea|input|select|a|div|span|section|form)(?=[.#[\s]|$)/i;
const UTILITY_TOKENS = new Set(['btn', 'pg', 'ny', 'hx', 'ex', 'el', 'ctl', 'ctrl']);

export function tokens(text: string): string[] {
	return text
		.replace(/([a-z0-9])([A-Z])/g, '$1 $2')
		.toLowerCase()
		.split(/[^a-z0-9]+/)
		.filter((t) => t.length > 1);
}

export const overlap = (list: string[], set: Set<string>): number =>
	list.filter((t) => set.has(t)).length;

export function semanticPropBase(raw: string, kind: 'action' | 'field' | 'route'): string {
	const fallback = PROP_FALLBACK[kind];
	const trimmed = raw.trim();
	const isSelectorLike = /[.#[]/.test(trimmed) && SELECTOR_TAG_RE.test(trimmed);
	if (!isSelectorLike) {
		const cleaned = toCamelCase(trimmed.replace(/[^A-Za-z0-9]+/g, ' ').trim());
		return /^[A-Za-z_$]/.test(cleaned) ? cleaned : fallback;
	}
	const isInputTag = /^(?:textarea|input|select)(?=[.#[\s]|$)/i.test(trimmed);
	const stripped = trimmed.replace(SELECTOR_TAG_RE, ' ').replace(/[^A-Za-z0-9]+/g, ' ').trim();
	const parts = stripped.split(/\s+/).filter(Boolean);
	const deduped: string[] = [];
	for (const part of parts) {
		const lower = part.toLowerCase();
		if (UTILITY_TOKENS.has(lower)) continue;
		if (deduped.length && deduped[deduped.length - 1].toLowerCase() === lower) continue;
		deduped.push(part);
	}
	const stemParts =
		deduped.length >= 2 && deduped[0].toLowerCase() === 'feedback' && deduped[1].toLowerCase() === 'note'
			? deduped.slice(1)
			: deduped;
	const stem = toCamelCase(stemParts.join(' '));
	if (!stem || !/^[A-Za-z_$]/.test(stem)) return fallback;
	if (kind === 'action') {
		const pascal = toPascalCase(stemParts.join(' '));
		if (isInputTag) return `on${pascal}Change`;
		if (/^(?:on[A-Z]|submit|open|send|toggle|select|filter|confirm|review|retry|sign)/i.test(stem)) return stem;
		return `on${pascal}`;
	}
	return stem;
}

export function uniqueProp(
	used: Set<string>,
	component: string,
	raw: string,
	kind: 'action' | 'field' | 'route'
): string {
	const fallback = PROP_FALLBACK[kind];
	const rawBase = semanticPropBase(raw, kind);
	const limited = rawBase.length > maxPropLength ? rawBase.substring(0, maxPropLength) : rawBase;
	const base = forbiddenProps.has(limited) ? fallback : limited;
	let candidate = base;
	let n = 2;
	while (used.has(component + ' ' + candidate)) {
		candidate = base + String(n);
		n += 1;
	}
	used.add(component + ' ' + candidate);
	return candidate;
}

export function assignComponent(
	item: { kind?: 'action' | 'field' | 'route'; label: string; selector: string; component?: string },
	defaultComponent: string,
	candidates: string[],
	kind: 'page' | 'component'
): string {
	if (item.component && SVELTE_PATH_RE.test(item.component)) return item.component;
	if (item.component) return toSveltePath(item.component, 'component');
	if (kind === 'component' || item.kind === 'route' || !candidates.length) return defaultComponent;
	const itemTokens = new Set(tokens(item.label + ' ' + item.selector));
	let best = defaultComponent;
	let bestScore = 0;
	for (const comp of candidates) {
		const name = comp.split('/').pop()?.replace(/\.svelte$/, '') ?? '';
		if (name.endsWith('Shell')) continue;
		const score = tokens(name).filter((t) => itemTokens.has(t)).length;
		if (score > bestScore) {
			bestScore = score;
			best = comp;
		}
	}
	return best;
}

export function matchDeclaredProp(
	declared: Map<string, string> | null,
	used: Set<string>,
	component: string,
	raw: string,
	kind: 'action' | 'field'
): string | undefined {
	if (!declared) return undefined;
	const ok = (name: string, type: string) =>
		name !== 'children' &&
		name !== 'pathname' &&
		!used.has(component + ' ' + name) &&
		(kind === 'action' ? type.includes('=>') : !type.includes('=>'));
	const cleaned = toCamelCase(raw.replace(/[^A-Za-z0-9]+/g, ' ').trim());
	const direct = declared.get(cleaned);
	if (direct && ok(cleaned, direct)) return cleaned;
	const rawTokens = new Set(tokens(raw));
	let best: { name: string; score: number } | undefined;
	let tied = false;
	for (const [name, type] of declared) {
		if (!ok(name, type)) continue;
		const score = overlap(tokens(name), rawTokens);
		if (!score) continue;
		if (!best || score > best.score) {
			best = { name, score };
			tied = false;
		} else if (score === best.score) tied = true;
	}
	return best && !tied ? best.name : undefined;
}
