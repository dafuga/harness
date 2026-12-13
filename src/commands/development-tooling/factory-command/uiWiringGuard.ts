// @harness-uid u_kw7hf3onif
import { z } from 'zod';
import { toPascalCase } from '../../../core/case';

const recSchema = z.record(z.string(), z.unknown());
export const SVELTE_PATH_RE = /^(?:packages\/[\w-]+\/)?src\/(?:[\w-]+\/)*[A-Za-z]\w*\.svelte$/;

export const HARNESS_META_FACTORIES = new Set([
	'BuildFactory',
	'PlanFactory',
	'DesignFactory',
	'TestFactory',
	'UIDesignFactory',
	'UIPlanFactory',
	'UIBuildFactory',
	'FactoryPlanFactory',
	'FactoryBuildFactory',
	'UiDesign'
]);

const DESTRUCTIVE_GROUPS: string[][] = [
	['delete', 'remove', 'destroy', 'drop', 'purge', 'wipe'],
	['save', 'submit', 'create', 'write', 'publish', 'commit', 'push'],
	['reset', 'archive']
];

const NON_ROUTE_SLUGS = new Set([
	'more',
	'menu',
	'account',
	'chief',
	'scope',
	'work',
	'personal',
	'close',
	'back'
]);

export const STATE_TEMPLATES: Record<string, [string, string]> = {
	loading: ['Initial data for %s is loading', 'Loading placeholder and disabled actions'],
	empty: ['No records are available for %s', 'Empty state message with primary action'],
	error: ['A factory step fails for %s', 'Inline error notice with retry option'],
	populated: ['Factory outputs are ready for %s', 'Rendered data fields and active controls'],
	disabled: ['Controls are unavailable in %s', 'Disabled interactive controls'],
	offline: ['Device or host is offline for %s', 'Offline banner and disabled mutations'],
	'pending approval': [
		'An action in %s awaits approval',
		'Pending approval badge preventing duplicate submits'
	]
};

function wordTokens(text: string): string[] {
	return text
		.replace(/([a-z0-9])([A-Z])/g, '$1 $2')
		.toLowerCase()
		.split(/[^a-z0-9]+/)
		.filter(Boolean);
}

export function isMetaFactory(name: string, target: string): boolean {
	if (!HARNESS_META_FACTORIES.has(name)) return false;
	return name.toLowerCase() !== target.toLowerCase();
}

/** Refuse binding a non-destructive UI element (e.g. nav link) to a destructive/mutating step. */
export function isDestructiveStepMatch(elementText: string, stepText: string): boolean {
	const stepTokens = new Set(wordTokens(stepText));
	const elemTokens = new Set(wordTokens(elementText));
	for (const group of DESTRUCTIVE_GROUPS) {
		if (!group.some((v) => stepTokens.has(v))) continue;
		if (!group.some((v) => elemTokens.has(v))) return true;
	}
	return false;
}

function slugToRoute(raw: string): string | undefined {
	const slug = raw
		.trim()
		.replace(/^[#/]+/, '')
		.toLowerCase()
		.replace(/[^a-z0-9/_-]+/g, '');
	if (!slug || NON_ROUTE_SLUGS.has(slug)) return undefined;
	return '/' + slug;
}

function rowAttrs(row: Record<string, unknown>): Record<string, unknown> {
	return row.attributes && typeof row.attributes === 'object' && !Array.isArray(row.attributes)
		? (row.attributes as Record<string, unknown>)
		: {};
}

function routeFromSelector(selector: string): string | undefined {
	const navMatch = /#nav-([a-z0-9_-]+)/i.exec(selector);
	if (navMatch) return slugToRoute(navMatch[1]);
	return /#brand-logo\b/i.test(selector) ? '/home' : undefined;
}

export function inferRoutePath(row: Record<string, unknown>): string | undefined {
	if (typeof row.route === 'string' && row.route.trim()) return slugToRoute(row.route);
	const attrs = rowAttrs(row);
	if (typeof attrs['data-page'] === 'string' && attrs['data-page'])
		return slugToRoute(attrs['data-page']);
	const href = typeof row.href === 'string' ? row.href : String(attrs.href ?? '');
	if (href.startsWith('/') || href.startsWith('#')) return slugToRoute(href);
	return typeof row.selector === 'string' ? routeFromSelector(row.selector) : undefined;
}

export function canonicalSelectorId(selector: string): string | undefined {
	const match = /#([A-Za-z0-9_-]+)/.exec(selector);
	return match ? `#${match[1]}` : undefined;
}

const SHELL_CHROME_ID_RE = /^#(brand-logo|scope-[\w-]+|account-btn|nav-[\w-]+|chief-btn)$/i;

export function isShellChromeSelector(selector: string, attrs?: Record<string, unknown>): boolean {
	if (attrs?.['data-context-frame'] === 'true') return true;
	const id = canonicalSelectorId(selector);
	return Boolean(id && SHELL_CHROME_ID_RE.test(id));
}

export function isEligibleFactoryPort(
	portTokens: string[],
	own: Set<string>,
	domainHits: number,
	blocked: boolean
): boolean {
	if (blocked) return false;
	if (domainHits > 0) return true;
	return (
		portTokens.length >= 2 && portTokens.filter((t) => own.has(t)).length === portTokens.length
	);
}

export function toSveltePath(name: string, kind: 'page' | 'component'): string {
	if (SVELTE_PATH_RE.test(name)) return name;
	const clean = toPascalCase(
		name
			.replace(/\.svelte$/i, '')
			.replace(/[^A-Za-z0-9]+/g, ' ')
			.trim()
	);
	const file = clean || (kind === 'component' ? 'TargetComponent' : 'TargetPage');
	return kind === 'component' ? `src/components/${file}.svelte` : `src/pages/${file}.svelte`;
}

function entryPath(item: unknown): string | undefined {
	if (typeof item === 'string' && item.trim()) return toSveltePath(item.trim(), 'component');
	const rec = recSchema.safeParse(item).data;
	if (!rec) return undefined;
	if (typeof rec.path === 'string' && SVELTE_PATH_RE.test(rec.path)) return rec.path;
	const name = typeof rec.name === 'string' ? rec.name : '';
	const title = typeof rec.title === 'string' ? rec.title : '';
	const label = (name || title).trim();
	return label ? toSveltePath(label, 'component') : undefined;
}

export function collectComponents(input: Record<string, unknown>): string[] {
	const found = new Set<string>();
	const keys = [
		'plan-shared output',
		'plan-sections output',
		'shared library index',
		'repo modules index'
	];
	for (const key of keys) {
		const raw = input[key];
		const list = Array.isArray(raw)
			? raw
			: (recSchema.safeParse(raw).data?.components as unknown[]);
		if (!Array.isArray(list)) continue;
		for (const item of list) {
			const p = entryPath(item);
			if (p) found.add(p);
		}
	}
	return [...found];
}
