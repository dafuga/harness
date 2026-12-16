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
	const words = wordTokens(stepText);
	// A leading "open create" only opens the form; later words are still checked.
	const opensForm = words[0] === 'open' && words[1] === 'create';
	const stepTokens = new Set(opensForm ? words.slice(2) : words);
	const elemTokens = new Set(wordTokens(elementText));
	for (const group of DESTRUCTIVE_GROUPS) {
		if (!group.some((v) => stepTokens.has(v))) continue;
		if (!group.some((v) => elemTokens.has(v))) return true;
	}
	return false;
}

const CONTENT_NAV_ROUTES: Array<[RegExp, string]> = [
	[/^(?:open\s+inbox|needs\s+you)$/i, '/needs-you'],
	[/^(?:view\s+task|open\s+task)$/i, '/tasks/:id'],
	[/^(?:view\s+tasks|tasks)$/i, '/tasks'],
	[/^(?:view\s+agents|agents)$/i, '/agents'],
	[/^(?:open\s+project)$/i, '/projects/:id'],
	[/^(?:projects)$/i, '/projects'],
	[/^(?:open\s+steps)$/i, '/plans/:id'],
	[/^(?:back\s+to\s+home)$/i, '/home']
];

function slugToRoute(raw: string): string | undefined {
	const slug = raw
		.trim()
		.replace(/^[#/]+/, '')
		.toLowerCase()
		.replace(/[^a-z0-9/_:-]+/g, '');
	if (!slug || NON_ROUTE_SLUGS.has(slug)) return undefined;
	return '/' + slug;
}

function firstNonEmpty(values: unknown[]): string {
	for (const v of values) {
		if (typeof v === 'string' && v.trim()) return v.trim();
	}
	return '';
}

function contentNavRoute(
	row: Record<string, unknown>,
	attrs: Record<string, unknown>
): string | undefined {
	const tag = firstNonEmpty([row.tag, row.tagName]).toLowerCase();
	if (
		(tag && tag !== 'button' && tag !== 'a') ||
		firstNonEmpty([row.field, row.dataField, attrs['data-field']])
	)
		return undefined;
	const raw = firstNonEmpty([row.label, row.text, attrs['aria-label'], attrs.title]);
	if (!raw) return undefined;
	const cleaned = raw
		.replace(/[←→↗]+/g, '')
		.replace(/\s+/g, ' ')
		.trim();
	return CONTENT_NAV_ROUTES.find(([re]) => re.test(cleaned))?.[1];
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
	const attrs = rowAttrs(row);
	const explicit = firstNonEmpty([row.route, attrs['data-page']]);
	if (explicit) return slugToRoute(explicit);
	const href = firstNonEmpty([row.href, attrs.href]);
	if (href.startsWith('/') || href.startsWith('#')) return slugToRoute(href);
	const sel = firstNonEmpty([row.selector]);
	return (sel ? routeFromSelector(sel) : undefined) ?? contentNavRoute(row, attrs);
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
		'shared library index',
		'repo modules index',
		'plan-shared output',
		'plan-sections output'
	];
	for (const key of keys) {
		const raw = input[key];
		const list = Array.isArray(raw)
			? raw
			: (recSchema.safeParse(raw).data?.components as unknown[]);
		if (!Array.isArray(list)) continue;
		for (const item of list) {
			const p = entryPath(item);
			if (!p) continue;
			const suffix = p.slice(p.lastIndexOf('/'));
			if (key.startsWith('plan-') && [...found].some((path) => path.endsWith(suffix))) continue;
			found.add(p);
		}
	}
	return [...found];
}
