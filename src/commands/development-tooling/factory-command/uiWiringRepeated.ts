// @harness-uid u_kw7hf3onif
// Repeated DOM structures: artboard examples repeat one item shape per row
// (li:nth-of-type(N), #pg-open-task-N). Feeding every example to the planner
// invents one step/action per sample. Collapse each repeated group to ONE
// collection item with nested item fields, plus ONE shared route/action.
import type { RepeatedInventoryItem } from './uiWiringRepeated.types';

export function normalizeRepeatedSelector(selector: string): string {
	return selector
		.replace(/:nth-(?:of-type|child)\(\d+\)/g, '')
		.replace(/#([A-Za-z][\w-]*?)-\d+(?=$|[\s.:#>[+~])/g, '#$1');
}

export function routeTemplate(route: string): string {
	return route.replace(/\/\d+(?=\/|$)/g, '/:id');
}

function classOf(segment: string): string | undefined {
	return /\.([A-Za-z][\w-]*)/.exec(segment)?.[1];
}

export function segmentLabel(segment: string): string {
	const cls = classOf(segment);
	if (cls) return cls;
	return (/#([\w-]+)/.exec(segment)?.[1] ?? segment).replace(/^[a-z]+(?=[.#])/, '') || segment;
}

/** Split `main .ny-grid > li .ny-q` into container `main .ny-grid > li` + tail `.ny-q`. */
function splitContainer(selector: string): { container: string; tail: string } {
	const match = /^(.*?)(\s*>\s*|\s+)(\S+)$/.exec(selector.trim());
	if (!match) return { container: selector, tail: selector };
	return { container: match[1].trim(), tail: match[3] };
}

function containerLabel(container: string, tail: string): string {
	const segments = container.split(/\s*>\s*|\s+/).filter(Boolean);
	const last = segments[segments.length - 1] ?? '';
	if (/^[a-z][\w-]*$/i.test(last) && segments.length > 1)
		return classOf(segments[segments.length - 2]) ?? last;
	return segmentLabel(last || tail);
}

function collapseFields(items: RepeatedInventoryItem[]): Map<string, RepeatedInventoryItem> {
	const byTail = new Map<string, RepeatedInventoryItem[]>();
	for (const item of items) {
		if (item.kind !== 'field') continue;
		const key = normalizeRepeatedSelector(item.selector);
		byTail.set(key, [...(byTail.get(key) ?? []), item]);
	}
	const containers = new Map<string, { tails: Map<string, RepeatedInventoryItem[]> }>();
	for (const [normalized, members] of byTail) {
		if (new Set(members.map((m) => m.selector)).size < 2) continue;
		const { container, tail } = splitContainer(normalized);
		const group = containers.get(container) ?? { tails: new Map() };
		group.tails.set(tail, members);
		containers.set(container, group);
	}
	const collapsed = new Map<string, RepeatedInventoryItem>();
	for (const [container, group] of containers) {
		const tails = [...group.tails.keys()].sort();
		const member = [...group.tails.values()][0][0];
		collapsed.set(container, {
			kind: 'field',
			selector: container,
			label: containerLabel(container, tails[0] ?? container),
			...(member.component ? { component: member.component } : {}),
			itemFields: tails.map((tail) => ({ selector: tail, label: segmentLabel(tail) }))
		});
	}
	return collapsed;
}

function interactiveKey(item: RepeatedInventoryItem): string | undefined {
	if (item.kind === 'field') return undefined;
	const base = normalizeRepeatedSelector(item.selector);
	if (item.kind === 'route')
		return item.label ? `${base}|${routeTemplate(item.route ?? '')}|${item.label}` : undefined;
	return `${base}|${item.label}`;
}

function groupInteractive(items: RepeatedInventoryItem[]): Map<string, RepeatedInventoryItem[]> {
	const groups = new Map<string, RepeatedInventoryItem[]>();
	for (const item of items) {
		const key = interactiveKey(item);
		if (key) groups.set(key, [...(groups.get(key) ?? []), item]);
	}
	return groups;
}

function collapsedInteractiveOf(
	groups: Map<string, RepeatedInventoryItem[]>
): Map<string, RepeatedInventoryItem> {
	const collapsed = new Map<string, RepeatedInventoryItem>();
	for (const [key, members] of groups) {
		if (new Set(members.map((m) => m.selector)).size < 2) continue;
		const shortest = [...members].sort((a, b) => a.selector.length - b.selector.length)[0];
		collapsed.set(key, {
			...shortest,
			route: shortest.route ? routeTemplate(shortest.route) : shortest.route
		});
	}
	return collapsed;
}

// A stat grid repeats tile shape with a DIFFERENT action per tile (Home
// counts); a list repeats one item shape with the SAME Open affordance per
// item (Tasks). Only the latter is a collection, so field collapse requires
// a repeated interactive group on the same page.
export function collapseRepeatedItems(items: RepeatedInventoryItem[]): RepeatedInventoryItem[] {
	const groups = groupInteractive(items);
	const hasRepeated = [...groups.values()].some(
		(members) => new Set(members.map((m) => m.selector)).size > 1
	);
	const fieldContainers = hasRepeated
		? collapseFields(items)
		: new Map<string, RepeatedInventoryItem>();
	const collapsedInteractive = collapsedInteractiveOf(groups);
	const seen = new Set<string>();
	const out: RepeatedInventoryItem[] = [];
	for (const item of items) {
		const replacement = replacementFor(item, fieldContainers, collapsedInteractive, seen);
		if (replacement !== null) out.push(replacement ?? item);
	}
	return out;
}

/** Collapsed replacement, null to drop a duplicate example, undefined to keep the item. */
function replacementFor(
	item: RepeatedInventoryItem,
	fieldContainers: Map<string, RepeatedInventoryItem>,
	collapsedInteractive: Map<string, RepeatedInventoryItem>,
	seen: Set<string>
): RepeatedInventoryItem | null | undefined {
	if (item.kind === 'field') {
		const container = splitContainer(normalizeRepeatedSelector(item.selector)).container;
		const hit = fieldContainers.get(container);
		if (!hit) return undefined;
		if (seen.has(container)) return null;
		seen.add(container);
		return hit;
	}
	const key = interactiveKey(item);
	const hit = key ? collapsedInteractive.get(key) : undefined;
	if (!hit || !key) return undefined;
	if (seen.has('x:' + key)) return null;
	seen.add('x:' + key);
	return hit;
}
