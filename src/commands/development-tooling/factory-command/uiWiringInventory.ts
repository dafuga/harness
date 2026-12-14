// @harness-uid u_kw7hf3onif
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';
import { canonicalSelectorId, inferRoutePath, isShellChromeSelector } from './uiWiringGuard';
import { collapseRepeatedItems, routeTemplate } from './uiWiringRepeated';

const record = z.record(z.string(), z.unknown());
const controls = new Set(['button', 'input', 'select', 'textarea', 'a', 'form', 'summary']);
const roles = new Set(['button', 'link', 'tab', 'checkbox', 'switch', 'menuitem', 'radio', 'option', 'slider']);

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

const MOUNT_PREFIX_RE = /^\/(?:harness|preview)(?=\/|$)/i;
const SINGLE_VIEW_ROUTES = new Set(['/plans', '/needs-you', '/reminders', '/agents', '/scheduled', '/settings', '/vault', '/home']);

/** Normalize an internal link into a plain route accepted by the preview mount. */
export function normalizePlainRoute(raw: string): string | undefined {
	const trimmed = raw.trim();
	if (!trimmed || /^\/\/|^[a-z][a-z0-9+.-]*:/i.test(trimmed)) return undefined;
	const noHashPrefix = trimmed.replace(/^#(?=\/)/, '');
	const [rawPath, rawQuery = ''] = noHashPrefix.split('?');
	const pathOnly = rawPath.split('#')[0]?.trim() ?? '';
	if (!pathOnly || pathOnly.startsWith('//')) return undefined;
	let clean = ('/' + pathOnly.replace(/^\/+|\/+$/g, '')).toLowerCase();
	if (MOUNT_PREFIX_RE.test(clean)) clean = clean.replace(MOUNT_PREFIX_RE, '') || '/home';
	if (clean === '/') return '/home';
	const templated = routeTemplate(clean);
	const base = '/' + (templated.split('/').filter(Boolean)[0] ?? '');
	const normalizedPath = SINGLE_VIEW_ROUTES.has(base) && templated !== base ? base : templated;
	const query = rawQuery.split('#')[0].replace(/[^a-z0-9_=&.-]+/gi, '');
	return query ? `${normalizedPath}?${query}` : normalizedPath;
}

function identify(row: z.infer<typeof record>, i: number) {
	const attrs = record.safeParse(row.attributes).data ?? {};
	const tag = first(row.tag, row.tagName).toLowerCase();
	const role = first(row.role, attrs.role);
	const selector = first(row.selector, row.id, row.name, tag + '-' + (i + 1));
	const explicitHref = first(row.href, attrs.href);
	const rawRoute =
		explicitHref && (/^\/|^#\//.test(explicitHref))
			? explicitHref
			: inferRoutePath({ ...row, selector });
	const route = rawRoute ? normalizePlainRoute(rawRoute) : undefined;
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
		const label = first(row.label, row.text, attrs['aria-label'], attrs.title, route.slice(1), selector);
		items.push({ ...base, kind: 'route', selector, label, route });
	} else if (action) {
		const label = first(row.label, row.text, attrs['aria-label'], attrs.title, row.action, selector);
		items.push({ ...base, kind: 'action', selector, label });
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
	// Repeated DOM examples (nth-of-type rows, numbered open buttons) reach
	// the planner as ONE collection row with nested item fields + ONE route.
	return collapseRepeatedItems([...merged.values()]);
}

const COMP_BASES = [
	'packages/reports/src/built/components/',
	'packages/reports/src/built/components/shared-primitives/',
	'packages/reports/src/built/components/planning-collaboration/',
	'packages/reports/src/components/',
	'packages/reports/src/components/projects-sessions/hub-home/'
];

export function previewRoutes(root: string): Set<string> | undefined {
	const file = resolve(root, 'packages/reports/src/built/hubPagesRoutes.ts');
	if (!existsSync(file)) return undefined;
	const routes = new Set<string>();
	for (const m of readFileSync(file, 'utf8').matchAll(/route:\s*['"]([^'"]+)['"]/g)) routes.add(m[1]);
	return routes.size ? routes : undefined;
}

function reportCandidates(component: string): string[] {
	if (component.startsWith('packages/hub/src/')) return ['packages/reports/src/' + component.slice(17)];
	if (component.startsWith('src/built/')) return ['packages/reports/src/built/' + component.slice(10)];
	if (component.startsWith('src/pages/')) {
		const rest = component.slice(10);
		return [`packages/reports/src/built/pages/${rest}`, `packages/reports/src/pages/${rest}`];
	}
	if (component.startsWith('src/components/')) return COMP_BASES.map((b) => b + component.slice(15));
	return component.startsWith('packages/reports/src/') ? [component] : [];
}

export function rebindComponentPath(root: string, component: string, allowUninstalled: boolean): string | undefined {
	const hasReports = existsSync(resolve(root, 'packages/reports/src'));
	const hit = hasReports ? reportCandidates(component).find((c) => existsSync(resolve(root, c))) : undefined;
	if (hit) return hit;
	if (existsSync(resolve(root, component))) return component;
	if (!hasReports) return component;
	if (!allowUninstalled) return undefined;
	return component.startsWith('packages/hub/') || component.startsWith('packages/reports/') ? undefined : component;
}
