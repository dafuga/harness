import type { HubPageId, HubPageRoute, HubWiringPlan } from './hubPagesRoutes.types';

/**
 * Page routes derived from the command plans in `output/ember/<name>/ui-wiring.json`
 * (Vault-2 and HubPagesShell-2 included) and
 * `../harness-hub-ember-plans/output/ember/{Agents,Home,TaskDetail,NeedsYouAnswer}`.
 * Every pattern below is a `route` binding step in one of those plans; the
 * routes test re-derives the set from the plan files and fails on drift.
 * Detail pages keep their parent section active in the shell nav.
 */
export const hubPageRoutes: readonly HubPageRoute[] = [
	{ page: 'home', route: '/home', nav: 'home' },
	{ page: 'tasks', route: '/tasks', nav: 'tasks' },
	{ page: 'taskDetail', route: '/tasks/:id', nav: 'tasks' },
	{ page: 'reminders', route: '/reminders', nav: 'reminders' },
	{ page: 'agents', route: '/agents', nav: 'agents' },
	{ page: 'projects', route: '/projects', nav: 'projects' },
	{ page: 'projectDetail', route: '/projects/:id', nav: 'projects' },
	{ page: 'scheduled', route: '/scheduled', nav: 'scheduled' },
	{ page: 'plans', route: '/plans', nav: 'plans' },
	{ page: 'settings', route: '/settings', nav: 'settings' },
	{ page: 'vault', route: '/vault', nav: 'vault' },
	{ page: 'needsYouAnswer', route: '/needs-you', nav: 'home' }
];

/** @pure Every distinct route pattern a set of wiring plans binds, sorted. */
export function deriveHubRoutePatterns(plans: readonly HubWiringPlan[]): string[] {
	const patterns = new Set<string>();
	for (const plan of plans) {
		for (const binding of plan.bindings) {
			if (binding.kind === 'route' && typeof binding.route === 'string') {
				patterns.add(binding.route);
			}
		}
	}
	return [...patterns].sort();
}

function segments(path: string): string[] {
	return path.split('/').filter(Boolean);
}

function matches(pattern: string, path: string): boolean {
	const want = segments(pattern);
	const got = segments(path);
	return (
		want.length === got.length &&
		want.every((part, index) => part.startsWith(':') || part === got[index])
	);
}

/**
 * @pure The composition page for a pathname, or null when no plan route
 * matches. The root and `/home` are Home; an exact pattern beats a
 * `:param` pattern of the same shape.
 */
export function hubPageForRoute(pathname: string): HubPageId | null {
	const path = (pathname.split(/[?#]/)[0] ?? '').replace(/\/+$/, '') || '/';
	if (path === '' || path === '/') return 'home';
	const exact = hubPageRoutes.find((entry) => entry.route === path);
	if (exact) return exact.page;
	const param = hubPageRoutes.find(
		(entry) => entry.route.includes(':') && matches(entry.route, path)
	);
	return param ? param.page : null;
}
