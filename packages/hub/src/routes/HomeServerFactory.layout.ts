import { env } from '$env/dynamic/private';
import operations from '../../../../designs/page-operations.json';
import { identityFor, hasPageShare } from './api/hub-home/HomeServerFactory.pageData';
import { hubEnvConfig } from '../configs/development-tooling/hubEnvConfig';
import type { LayoutServerLoad } from './$types';
import { serverPage } from '../../../engine/src/lib/development-tooling/pageAccess';
import registry from '../../../../designs/page-access.json';
import { browserAuth } from '../utils/accounts-access/browserAuth';
import { browserApi } from './browserApi';
import { pageIO, views } from '../components/projects-sessions/HubRootPage.views';
import { canView, renderViewData } from '../../../engine/src/lib/development-tooling/pageActions';
import { readHome } from '../components/projects-sessions/hubHomeClient';

const workspace = new Set(['/', '/settings', '/tasks', '/reminders', '/projects']);
export const load = (async ({ route, url, fetch, setHeaders, platform }) => {
	if (!route.id || !workspace.has(route.id)) return { initial: null };
	setHeaders({ 'cache-control': 'private, no-store' });
	const requested = url.searchParams.get('page') ?? (route.id.slice(1) || 'home');
	const page = Object.hasOwn(registry.pages, requested) ? requested : '';
	const api = browserApi((path, init) =>
		fetch(path, { headers: init?.headers, redirect: 'manual', credentials: 'same-origin' })
	);
	const plan = Object.hasOwn(views.pages, page) ? views.pages[page] : undefined;
	const config = hubEnvConfig({
		...env,
		...platform?.env
	});
	const ownerId = config.HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID;
	const rolesFor = (actor: string) => identityFor(actor, { ownerId }).roles;
	const initial = await serverPage(
		page,
		browserAuth(api).status,
		(key) => readHome(api, key),
		(actor) => plan?.permission !== 'public' && canView(plan?.permission, rolesFor(actor))
	).catch(() => null);
	const actor = initial?.status.actor?.id ?? null;
	const viewer = actor ? { actor, roles: rolesFor(actor) } : null;
	if (!plan || !initial) return { initial, viewer, view: null };
	const shared =
		!!actor &&
		plan.sharing === 'view' &&
		(await hasPageShare(page, actor, { ownerId, db: config.DB }).catch(() => false));
	const published: Record<string, string[]> = operations.execution.publicReads;
	const data = await renderViewData(
		page,
		plan,
		viewer?.roles ?? null,
		!!initial.home?.granted,
		published[page] ?? [],
		pageIO(api),
		shared
	).catch(() => null);
	return { initial, viewer, view: data && { page, actor, data, shared } };
}) satisfies LayoutServerLoad;
