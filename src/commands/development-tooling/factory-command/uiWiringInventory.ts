// @harness-uid u_kw7hf3onif
import { z } from 'zod';
import { canonicalSelectorId, inferRoutePath, isShellChromeSelector } from './uiWiringGuard';

const record = z.record(z.string(), z.unknown());
const controls = new Set(['button', 'input', 'select', 'textarea', 'a', 'form', 'summary']);
const roles = new Set([
	'button',
	'link',
	'tab',
	'checkbox',
	'switch',
	'menuitem',
	'radio',
	'option',
	'slider'
]);

function text(value: unknown) {
	return typeof value === 'string' ? value.trim() : '';
}

function first(...values: unknown[]) {
	return values.map(text).find(Boolean) ?? '';
}

function isDerivedLabel(label: string, selector: string, route?: string): boolean {
	return (
		!label ||
		label === selector ||
		(Boolean(route) && label === route?.slice(1)) ||
		/^[a-z]+#[\w-]+(?:\.[\w-]+)*$/i.test(label)
	);
}

function identify(row: z.infer<typeof record>, i: number) {
	const attrs = record.safeParse(row.attributes).data ?? {};
	const tag = first(row.tag, row.tagName).toLowerCase();
	const role = first(row.role, attrs.role);
	const selector = first(row.selector, row.id, row.name, tag + '-' + (i + 1));
	const route =
		text(row.route).startsWith('/') && text(row.route).includes(':partId')
			? text(row.route)
			: inferRoutePath({ ...row, selector });
	const action = [
		controls.has(tag),
		roles.has(role),
		row.action,
		row.interactive,
		attrs.onclick,
		attrs['data-action']
	].some(Boolean);
	const field = first(row.field, row.dataField, attrs['data-field'], row.binding);
	const component = first(row.component, attrs['data-component']);
	const base = component ? { component } : {};
	const items: Array<{
		kind: 'action' | 'field' | 'route';
		selector: string;
		label: string;
		component?: string;
		route?: string;
	}> = [];
	if (route) {
		items.push({
			...base,
			kind: 'route',
			selector,
			label: first(row.label, row.text, attrs['aria-label'], attrs.title, route.slice(1), selector),
			route
		});
	} else if (action) {
		items.push({
			...base,
			kind: 'action',
			selector,
			label: first(row.label, row.text, attrs['aria-label'], attrs.title, row.action, selector)
		});
	}
	if (field || ['input', 'select', 'textarea', 'output'].includes(tag))
		items.push({ ...base, kind: 'field', selector, label: first(field, row.name, selector) });
	return items;
}

function rows(value: unknown): unknown[] {
	if (Array.isArray(value)) return value;
	const result = record.safeParse(value);
	if (!result.success) return [];
	const { artboards, elements } = result.data;
	if (Array.isArray(artboards)) return artboards.flatMap((board) => rows(board));
	return Array.isArray(elements) ? elements : [];
}

function isFramedPage(input: Record<string, unknown>): boolean {
	if (input.kind === 'component') return false;
	if (input.kind === 'page' || text(input.contextFrame)) return true;
	const manifest = record.safeParse(input.manifest).data;
	return Boolean(manifest && text(manifest.contextFrame));
}

function isFrameChromeRow(raw: unknown): boolean {
	const row = record.safeParse(raw).data;
	if (!row) return false;
	const attrs = record.safeParse(row.attributes).data;
	const sel = first(row.selector, row.id ? `#${text(row.id)}` : '');
	return isShellChromeSelector(sel, attrs);
}

export function planningInventory(input: Record<string, unknown>) {
	const scope = record.safeParse(input.applicationScope).data ?? {};
	const named = (value: unknown, key: string) =>
		rows(value).map((item) => {
			if (typeof item === 'string') return { selector: item, [key]: item };
			const entry = record.safeParse(item).data ?? {};
			return { ...entry, [key]: first(entry[key], entry.name, entry.label, entry.selector, key) };
		});
	const combined = [
		input['DOM element inventory'],
		input.domElements,
		input.elements,
		input.artboardDataFields,
		input.manifest
	]
		.flatMap(rows)
		.concat(named(scope.actions, 'action'), named(scope.dataFields, 'field'));
	return isFramedPage(input) ? combined.filter((row) => !isFrameChromeRow(row)) : combined;
}

function mergeDuplicate(
	prev: ReturnType<typeof identify>[number],
	item: ReturnType<typeof identify>[number]
) {
	const keepNewLabel =
		isDerivedLabel(prev.label, prev.selector, prev.route) &&
		!isDerivedLabel(item.label, item.selector, item.route);
	return {
		...prev,
		kind: prev.kind === 'route' || item.kind === 'route' ? ('route' as const) : prev.kind,
		route: prev.route ?? item.route,
		component: prev.component ?? item.component,
		label: keepNewLabel ? item.label : prev.label,
		selector: item.selector.length < prev.selector.length ? item.selector : prev.selector
	};
}

export function inventoryItems(value: unknown) {
	const items = rows(value).flatMap((row, i) => {
		const result = record.safeParse(row);
		return result.success ? identify(result.data, i) : [];
	});
	const merged = new Map<string, (typeof items)[number]>();
	for (const item of items) {
		const id = canonicalSelectorId(item.selector);
		const group = item.kind === 'field' ? 'field' : 'interactive';
		const key = id ? `${group} ${id}` : `${item.kind} ${item.selector}`;
		const prev = merged.get(key);
		merged.set(key, prev ? mergeDuplicate(prev, item) : item);
	}
	return [...merged.values()];
}

function detailSection(target: string, key: string, section: string | undefined) {
	const classes = key.split('.');
	if (classes.includes('card')) return section;
	if (target === 'ProjectDetail' && classes.includes('tile')) return 'pages';
	return undefined;
}
export function indexedRoute(
	routes: Set<string>,
	target: string,
	key: string,
	link: { href: string; label: string; index: number }
) {
	const { href, label, index } = link;
	if (href.startsWith('/')) return routes.has(href) ? href : undefined;
	if (!href.startsWith('#')) return undefined;
	const slug = href.slice(1) || label.trim().toLowerCase();
	const parts = '/projects/:id/parts';
	const section = ['pages', 'components', 'factories'].find(
		(s) => target.toLowerCase() === 'project' + s
	);
	const detail = detailSection(target, key, section);
	if (detail) return [parts + '/' + detail + '/:partId'].find((path) => routes.has(path));
	const match = [parts + '/' + slug, '/' + slug].find((path) => routes.has(path));
	if (match) return match;
	return breadcrumb(routes, slug, Boolean(section && key === 'a' && index === 1));
}
function breadcrumb(routes: Set<string>, slug: string, project: boolean) {
	if (!routes.has('/projects/:id/parts')) return undefined;
	if (slug === 'parts') return '/projects/:id/parts';
	return project && routes.has('/projects') ? '/projects/:id' : undefined;
}
