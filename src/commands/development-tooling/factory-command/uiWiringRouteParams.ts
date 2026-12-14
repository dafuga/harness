// @harness-uid u_kw7hf3onif

export type RouteParamBinding = {
	kind: 'action' | 'field' | 'route';
	selector: string;
	label: string;
	component: string;
	prop: string;
	factory: string;
	step: string;
	port: string;
	route?: string;
	apiRequest?: string;
	module?: string;
	moduleSha256?: string | null;
	definitionSha256?: string | null;
};

export type RouteParamPlan = {
	target?: string;
	kind?: 'page' | 'component';
	bindings: RouteParamBinding[];
	components?: Array<{
		component: string;
		actions: string[];
		fields: string[];
		missingFactories: string[];
	}>;
	states: Array<Record<string, unknown>>;
};

const PROJECT_ID_ROUTE_RE = /\/projects\/:(?:id|projectId)(?:\/|$)/i;
const PROJECT_ID_SOURCES = new Set(['projectId', 'project', 'projects', 'overview']);

function findPageComponent(plan: RouteParamPlan): string | undefined {
	return (
		plan.bindings.find((b) => b.component.includes('/pages/'))?.component ??
		plan.components?.find((c) => c.component.includes('/pages/'))?.component
	);
}

function hasProjectIdSource(plan: RouteParamPlan, pageComp: string): boolean {
	return plan.bindings.some(
		(b) => b.kind === 'field' && b.component === pageComp && PROJECT_ID_SOURCES.has(b.prop)
	);
}

function projectIdRoutes(plan: RouteParamPlan): string[] {
	const out: string[] = [];
	for (const b of plan.bindings) {
		if (b.kind !== 'route') continue;
		const r = (b.route ?? b.step).trim();
		if (PROJECT_ID_ROUTE_RE.test(r)) out.push(r);
	}
	return [...new Set(out)];
}

/**
 * Report routes whose `:param` (such as `:id` in `/projects/:id/...`) has no bound data
 * record or route-param prop on the page. Fails fast at planning time.
 */
export function missingRouteParamIssues(plan: RouteParamPlan): string[] {
	if (plan.kind === 'component') return [];
	const pageComp = findPageComponent(plan);
	if (!pageComp) return [];
	const routes = projectIdRoutes(plan);
	if (!routes.length || hasProjectIdSource(plan, pageComp)) return [];
	return [
		`Route parameter ":id" (projectId) in ${routes[0]} has no source on ${pageComp}; declare a required "projectId" page prop from "route param" with a sample value in every applicable state`
	];
}

/**
 * Deterministically add a required `projectId` page prop (source "route param") and its
 * fixture value across all applicable states (including `empty`) whenever a page binds
 * `/projects/:id/...` routes with no project-id-bearing record (`project`/`projects`/`overview`).
 * Pages that already supply a project id (`Projects`, `ProjectDetail`, `ProjectParts`) are unchanged.
 */
export function ensureRouteParamBindings<T extends RouteParamPlan>(
	plan: T
): { plan: T; changed: boolean } {
	if (plan.kind === 'component') return { plan, changed: false };
	const pageComp = findPageComponent(plan);
	if (!pageComp) return { plan, changed: false };
	if (!projectIdRoutes(plan).length || hasProjectIdSource(plan, pageComp)) {
		return { plan, changed: false };
	}

	const routeParamBinding: RouteParamBinding = {
		kind: 'field',
		selector: 'main',
		label: 'Project ID (route param)',
		component: pageComp,
		prop: 'projectId',
		factory: 'route',
		step: 'route-param',
		port: 'projectId',
		apiRequest: 'local only',
		module: 'route-param',
		moduleSha256: null,
		definitionSha256: null
	};

	const nextBindings = [...plan.bindings, routeParamBinding];
	const nextComponents = plan.components?.map((c) =>
		c.component === pageComp
			? {
					...c,
					fields: c.fields.includes('projectId -> route.route-param')
						? c.fields
						: [...c.fields, 'projectId -> route.route-param']
				}
			: c
	);

	const nextStates = plan.states.map((state) => {
		if (typeof state.notApplicable === 'string' && state.notApplicable.trim()) return state;
		const fp = state.fixtureProps as Record<string, Record<string, unknown>> | undefined;
		if (!fp || typeof fp !== 'object') return state;
		const pageProps = fp[pageComp] ?? {};
		if (typeof pageProps.projectId === 'string' && pageProps.projectId.trim()) return state;
		return {
			...state,
			fixtureProps: {
				...fp,
				[pageComp]: { ...pageProps, projectId: 'project-example' }
			}
		};
	});

	return {
		plan: {
			...plan,
			bindings: nextBindings,
			...(nextComponents ? { components: nextComponents } : {}),
			states: nextStates
		},
		changed: true
	};
}
