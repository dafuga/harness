import { openRoute, page } from './router.svelte';
import type { PreviewProps } from './shared';

/** URL/parameter bindings for the actual Hub page modules over their existing component fixtures. */
export function hubRoute(
	id: string,
	hostedAddress: string,
	projectId: string
): PreviewProps | undefined {
	const project = encodeURIComponent(projectId);
	const routes: Record<string, { route: string; path: string }> = {
		'hub.layout.root': { route: '/', path: '/' },
		'hub.page.accounts-access-devices': { route: '/(accounts-access)/devices', path: '/devices' },
		'hub.page.public-site-about': { route: '/(public-site)/about', path: '/about' },
		'hub.page.reminders': { route: '/reminders', path: '/reminders' },
		'hub.page.root': { route: '/', path: '/' },
		'hub.page.projects': { route: '/projects', path: '/projects' },
		'hub.page.settings': { route: '/settings', path: '/settings' },
		'hub.page.x-feed': { route: '/x-feed', path: '/x-feed' },
		'hub.page.tracker-overview': { route: '/tracker-overview', path: '/tracker-overview' },
		'hub.page.projects-project-id-harness-path': {
			route: '/projects/[projectId]/harness/[...path]',
			path: hostedAddress
		},
		'hub.page.projects-project-id-designs-canvas': {
			route: '/projects/[projectId]/designs/[canvas]',
			path: `/projects/${project}/designs/checkout`
		},
		'hub.page.projects-project-id-members': {
			route: '/projects/[projectId]/members',
			path: `/projects/${project}/members`
		},
		'hub.page.invite-project-id-invitation-id': {
			route: '/invite/[projectId]/[invitationId]',
			path: `/invite/${project}/preview-invitation`
		},
		'hub.page.native-handoff-id': {
			route: '/native/[handoffId]',
			path: '/native/preview-request'
		}
	};
	const shown = routes[id];
	if (!shown) return undefined;
	openRoute(shown.route, shown.path);
	return { data: {}, form: null, params: { ...page.params } };
}
