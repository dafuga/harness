// @harness-uid u_kw7hf3onif
import type { AST } from 'svelte/compiler';
import type { RouteParamPlan } from './uiWiringRouteParams';

const EXPLORER_OWN_ROUTE: Record<string, string> = {
	projectparts: '/projects/:id/parts',
	projectpages: '/projects/:id/parts/pages',
	projectpagedetail: '/projects/:id/parts/pages',
	projectcomponents: '/projects/:id/parts/components',
	projectcomponentdetail: '/projects/:id/parts/components',
	projectfactories: '/projects/:id/parts/factories',
	projectfactorydetail: '/projects/:id/parts/factories'
};

const HARDCODED_CRUMB_RE = /^(?:harness|card)$/i;
const ACTIVE_CLASS_RE = /\b(?:active|ex-tab-active|ex-crumb-current)\b/;

function attrLiteral(el: Record<string, unknown>, name: string): string {
	const attrs = (el.attributes as Array<Record<string, unknown>> | undefined) ?? [];
	const attr = attrs.find((a) => a.type === 'Attribute' && a.name === name);
	if (!attr || !Array.isArray(attr.value)) return '';
	return attr.value
		.filter((p) => (p as { type?: string }).type === 'Text')
		.map((p) => String((p as { data?: string }).data ?? ''))
		.join('')
		.trim();
}

function hasActiveMarker(el: Record<string, unknown>): boolean {
	if (attrLiteral(el, 'aria-current') === 'page') return true;
	if (ACTIVE_CLASS_RE.test(attrLiteral(el, 'class'))) return true;
	const attrs = (el.attributes as Array<Record<string, unknown>> | undefined) ?? [];
	return attrs.some((a) => a.type === 'ClassDirective' && ACTIVE_CLASS_RE.test(String(a.name ?? '')));
}

function walkTree(value: unknown, visit: (node: Record<string, unknown>) => void): void {
	if (!value || typeof value !== 'object') return;
	if (Array.isArray(value)) {
		for (const item of value) walkTree(item, visit);
		return;
	}
	const rec = value as Record<string, unknown>;
	visit(rec);
	for (const [k, v] of Object.entries(rec)) {
		if (!['loc', 'metadata', 'parent'].includes(k)) walkTree(v, visit);
	}
}

function staticOnlyText(fragment: unknown): string | undefined {
	let hasExpr = false;
	const texts: string[] = [];
	walkTree(fragment, (n) => {
		if (n.type === 'ExpressionTag') hasExpr = true;
		if (n.type === 'Text' && typeof n.data === 'string' && n.data.trim()) texts.push(n.data.trim());
	});
	return hasExpr ? undefined : texts.join(' ').trim();
}

function allTextIn(fragment: unknown): string {
	const texts: string[] = [];
	walkTree(fragment, (n) => {
		if (n.type === 'Text' && typeof n.data === 'string' && n.data.trim()) texts.push(n.data.trim());
	});
	return texts.join(' ');
}

function ownRouteFor(target: string): string | undefined {
	return EXPLORER_OWN_ROUTE[target.trim().toLowerCase()];
}

function fragmentReferencesProjectId(fragment: unknown): boolean {
	let found = false;
	const walkExpr = (node: unknown) => {
		if (found || !node || typeof node !== 'object') return;
		if (Array.isArray(node)) {
			for (const item of node) walkExpr(item);
			return;
		}
		const rec = node as Record<string, unknown>;
		if (rec.type === 'Identifier' && rec.name === 'projectId') {
			found = true;
			return;
		}
		if (
			rec.type === 'MemberExpression' &&
			!rec.computed &&
			rec.property &&
			typeof rec.property === 'object' &&
			(rec.property as Record<string, unknown>).type === 'Identifier' &&
			(rec.property as Record<string, unknown>).name === 'projectId'
		) {
			found = true;
			return;
		}
		for (const [k, v] of Object.entries(rec)) {
			if (k === 'start' || k === 'end' || k === 'loc' || k === 'attributes') continue;
			walkExpr(v);
		}
	};
	if (fragment && typeof fragment === 'object' && 'nodes' in fragment) {
		walkExpr((fragment as { nodes?: unknown }).nodes);
	}
	return found;
}

/**
 * Source-level checks for Explorer pages:
 * (1) Active/aria-current="page" only on the link matching the page's own route; at most one per nav.
 * (2) On ProjectParts, each section (#pages, #components, #factories) has its own empty sentence.
 * (3) Breadcrumb links never render hardcoded sample names ("Harness", "Card") or fall back to projectId.
 */
export function checkExplorerSource(params: {
	target: string;
	fragment: AST.Fragment;
	dynamicRoutes: ReadonlyMap<object, string>;
	issues: string[];
}): void {
	const ownRoute = ownRouteFor(params.target);
	if (!ownRoute) return;
	const isOverview = params.target.trim().toLowerCase() === 'projectparts';

	walkTree(params.fragment, (node) => {
		if (node.type === 'RegularElement' && node.name === 'nav') {
			const cls = attrLiteral(node, 'class');
			const isTabs = /\bex-tabs\b/.test(cls);
			const isCrumb = /\bex-crumb\b/.test(cls);
			const activeLinks: Array<{ route: string; label: string }> = [];
			walkTree(node.fragment, (child) => {
				if (child.type !== 'RegularElement' || child.name !== 'a') return;
				const label = staticOnlyText(child.fragment);
				if (isCrumb && label && HARDCODED_CRUMB_RE.test(label)) {
					params.issues.push(
						`Breadcrumb link renders hardcoded sample text ("${label}") instead of dynamic project/part data; render {overview?.projectName || 'Project'} (or {items[0]?.projectName || 'Project'} / {part?.projectName || 'Project'} / {part?.title}) instead.`
					);
				}
				if (isCrumb && fragmentReferencesProjectId(child.fragment)) {
					params.issues.push(
						`Breadcrumb link text references or falls back to projectId; render {overview?.projectName || 'Project'} (or {items[0]?.projectName || 'Project'} / {part?.projectName || 'Project'}) and keep projectId in href only.`
					);
				}
				if (hasActiveMarker(child)) {
					const route = params.dynamicRoutes.get(child) ?? attrLiteral(child, 'href');
					activeLinks.push({ route, label: label ?? '' });
				}
			});
			if (activeLinks.length > 1) {
				params.issues.push(
					`Navigation <nav class="${cls}"> has ${activeLinks.length} active/aria-current links; at most one link per nav may be active.`
				);
			}
			for (const act of activeLinks) {
				if (isOverview && isTabs) {
					params.issues.push(
						`Overview page ProjectParts must not mark any tab (${act.label || act.route}) active or aria-current="page" in nav.ex-tabs; only the Parts breadcrumb is current.`
					);
				} else if (isTabs && act.route && act.route !== ownRoute) {
					params.issues.push(
						`Selected tab (${act.route}) does not match ${params.target}'s own route (${ownRoute}); mark active/aria-current="page" only on the current page's tab.`
					);
				}
			}
		}

		if (isOverview && node.type === 'RegularElement' && node.name === 'section') {
			const id = attrLiteral(node, 'id').toLowerCase();
			if (id === 'pages' || id === 'components' || id === 'factories') {
				const text = allTextIn(node.fragment);
				if (!new RegExp(`\\bno\\s+${id}\\s+yet\\b`, 'i').test(text)) {
					params.issues.push(
						`Section "#${id}" on ProjectParts is missing its empty-state sentence ("No ${id} yet"); render an empty sentence when the section has no items.`
					);
				}
			}
		}
	});
}

/** Plan-level Explorer checks for (1) wrong active tab, (2) ProjectParts populated counts, (3) hardcoded crumb labels. */
export function explorerPlanIssues(plan: RouteParamPlan & { design?: Array<{ viewport: string; html: string }> }): string[] {
	const target = String(plan.target ?? '').trim();
	const ownRoute = ownRouteFor(target);
	if (!ownRoute || plan.kind === 'component') return [];
	const issues: string[] = [];
	const isOverview = target.toLowerCase() === 'projectparts';

	for (const b of plan.bindings) {
		if (b.kind === 'route' && /ex-crumb/.test(b.selector) && HARDCODED_CRUMB_RE.test(b.label.trim())) {
			issues.push(
				`Breadcrumb binding "${b.selector}" uses hardcoded sample label "${b.label}"; use a generic label ("Project" / "Part") and render dynamic projectName with fallback "Project" (never projectId as visible text).`
			);
		}
	}

	const desktop = plan.design?.find((d) => d.viewport === 'desktop')?.html ?? '';
	if (isOverview && /<nav[^>]*class=['"][^'"]*ex-tabs[^'"]*['"][^>]*>[\s\S]*?(?:class=['"][^'"]*\bactive\b|aria-current=['"]page['"])[\s\S]*?<\/nav>/i.test(desktop)) {
		issues.push('ProjectParts design nav.ex-tabs must not mark any tab active or aria-current="page" on the overview route');
	}

	if (isOverview) {
		const pop = plan.states.find((s) => String(s.name ?? '').toLowerCase() === 'populated') as
			| { fixtureProps?: Record<string, Record<string, unknown>> }
			| undefined;
		const pageComp = plan.bindings.find((b) => b.component.includes('/pages/'))?.component;
		const ov = pageComp ? (pop?.fixtureProps?.[pageComp]?.overview as Record<string, unknown> | undefined) : undefined;
		const changed = Array.isArray(ov?.changedParts) ? (ov!.changedParts as Array<{ kind?: string }>) : [];
		for (const kind of ['page', 'component', 'factory'] as const) {
			if (changed.filter((c) => String(c.kind ?? '').toLowerCase() === kind).length < 2) {
				issues.push(`ProjectParts populated overview.changedParts must include at least 2 "${kind}" items so all three sections render populated tiles`);
			}
		}
	}
	return issues;
}

/** Deterministically clean the 3 Explorer plan rules without a model call. */
export function ensureExplorerPlanClean<
	T extends RouteParamPlan & { design?: Array<{ viewport: string; html: string; css: string }> }
>(plan: T): { plan: T; changed: boolean } {
	const target = String(plan.target ?? '').trim();
	if (!ownRouteFor(target) || plan.kind === 'component') return { plan, changed: false };
	let changed = false;
	const isOverview = target.toLowerCase() === 'projectparts';

	const nextBindings = plan.bindings.map((b) => {
		if (b.kind === 'route' && /ex-crumb/.test(b.selector) && HARDCODED_CRUMB_RE.test(b.label.trim())) {
			changed = true;
			return { ...b, label: b.label.trim().toLowerCase() === 'harness' ? 'Project' : 'Part' };
		}
		return b;
	});

	const nextDesign = plan.design?.map((vp) => {
		let html = vp.html;
		if (isOverview) {
			html = html.replace(
				/(<nav[^>]*class=['"][^'"]*ex-tabs[^'"]*['"][^>]*>)([\s\S]*?)(<\/nav>)/gi,
				(_m, open: string, inner: string, close: string) =>
					open + inner.replace(/\s+class=['"]active['"]|\s+aria-current=['"]page['"]/gi, '') + close
			);
		}
		if (html !== vp.html) changed = true;
		return { ...vp, html };
	});

	let nextStates = plan.states;
	if (isOverview) {
		const pageComp = nextBindings.find((b) => b.component.includes('/pages/'))?.component;
		nextStates = plan.states.map((st) => {
			const name = String(st.name ?? '').toLowerCase();
			if (name === 'empty' && typeof st.shows === 'string' && !/no components yet/i.test(st.shows)) {
				changed = true;
				return { ...st, shows: 'PageHeading title Parts, breadcrumbs and tabs (no tab active), and per-section empty sentences: "No pages yet", "No components yet", "No factories yet".' };
			}
			if (name === 'populated' && pageComp && st.fixtureProps && typeof st.fixtureProps === 'object') {
				const fp = st.fixtureProps as Record<string, Record<string, unknown>>;
				const ov = (fp[pageComp]?.overview as Record<string, unknown> | undefined) ?? {};
				changed = true;
				return {
					...st,
					fixtureProps: {
						...fp,
						[pageComp]: {
							...fp[pageComp],
							overview: {
								...ov,
								schema: 1,
								projectId: (ov.projectId as string) || 'project-example',
								commit: (ov.commit as string) || 'a1b2c3d',
								status: 'ready',
								counts: { pages: 2, components: 2, factories: 2, changed: 6, planned: 6, withPlan: 6 },
								changedParts: [
									{ id: 'page-home', title: 'Home', kind: 'page', category: 'pages', preview: { scenario: 'populated', state: 'populated', viewport: 'desktop', thumbUrl: '/part-previews/sample-page-thumb.webp', fullUrl: '/part-previews/sample-page-full.webp' } },
									{ id: 'page-tasks', title: 'Tasks', kind: 'page', category: 'pages', preview: { scenario: 'populated', state: 'populated', viewport: 'desktop', thumbUrl: '/part-previews/sample-page-thumb.webp', fullUrl: '/part-previews/sample-page-full.webp' } },
									{ id: 'comp-card', title: 'Card', kind: 'component', category: 'components', preview: { scenario: 'populated', state: 'populated', viewport: 'desktop', thumbUrl: '/part-previews/sample-card-thumb.webp', fullUrl: '/part-previews/sample-card-full.webp' } },
									{ id: 'comp-pill', title: 'Pill', kind: 'component', category: 'components', preview: { scenario: 'populated', state: 'populated', viewport: 'desktop', thumbUrl: '/part-previews/sample-card-thumb.webp', fullUrl: '/part-previews/sample-card-full.webp' } },
									{ id: 'fac-read-tasks', title: 'ReadTasks', kind: 'factory', category: 'factories', preview: { scenario: 'plan-sheet', state: 'plan-sheet', viewport: 'sheet', thumbUrl: '/part-previews/sample-factory-thumb.webp', fullUrl: '/part-previews/sample-factory-full.webp' } },
									{ id: 'fac-read-plans', title: 'ReadPlans', kind: 'factory', category: 'factories', preview: null }
								]
							}
						}
					}
				};
			}
			return st;
		});
	}

	return {
		plan: { ...plan, bindings: nextBindings, ...(nextDesign ? { design: nextDesign } : {}), states: nextStates },
		changed
	};
}
