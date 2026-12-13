import type {
	HubNavId,
	HubShellNavItem,
	HubShellScopeRequest,
	HubShellScopeSelection
} from './hubShellRoutes.types';

/**
 * Plain routes from the HubPagesShell wiring output: the logo and Home go to
 * /home, then Tasks, Reminders, Agents, Projects, Scheduled, Plans, Settings
 * and Vault. The existing root page is also Home, so / activates Home too.
 * Needs-you routes are part of Home, so they intentionally activate Home.
 */
export const hubShellNavItems: readonly HubShellNavItem[] = [
	{ id: 'home', label: 'Home', href: '/home' },
	{ id: 'tasks', label: 'Tasks', href: '/tasks' },
	{ id: 'reminders', label: 'Reminders', href: '/reminders' },
	{ id: 'agents', label: 'Agents', href: '/agents' },
	{ id: 'projects', label: 'Projects', href: '/projects' },
	{ id: 'scheduled', label: 'Scheduled', href: '/scheduled' },
	{ id: 'plans', label: 'Plans', href: '/plans' },
	{ id: 'settings', label: 'Settings', href: '/settings' },
	{ id: 'vault', label: 'Vault', href: '/vault' }
];

/**
 * The live shell stays off until the built shell component and its factory
 * steps exist, so the current pages keep rendering exactly as they do today.
 */
export const hubShellEnabled = false;

/** @pure The plain route href for one shell destination. */
export function hubShellHref(id: HubNavId): string {
	return hubShellNavItems.find((item) => item.id === id)?.href ?? '/home';
}

/** @pure The active shell destination for a pathname, or null when frameless. */
export function hubNavForPathname(pathname: string): HubNavId | null {
	const segment = pathname.split('/').filter(Boolean)[0];
	if (segment === undefined || segment === 'home' || segment === 'needs-you') return 'home';
	const match = hubShellNavItems.find((item) => item.id === segment);
	return match ? match.id : null;
}

/**
 * @pure The scope the shell may show. Work is always safe to select. Personal
 * needs a loaded, authorized result; anything else keeps the previous scope.
 */
export function resolveHubShellScope(request: HubShellScopeRequest): HubShellScopeSelection {
	if (request.requested === 'work') return 'work';
	if (request.requested !== 'personal') return request.previous;
	return request.loadState === 'loaded' && request.authorized ? 'personal' : request.previous;
}

/** @pure Whether populated account identity may be shown in the shell. */
export function hubAccountIdentityVisible(loadState: string, name: string | null): boolean {
	return loadState === 'loaded' && typeof name === 'string' && name.trim() !== '';
}
