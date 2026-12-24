import type { LayoutServerLoad } from './$types';
import { serverPage } from '../../../engine/src/lib/development-tooling/pageAccess';
import registry from '../../../../designs/page-access.json';
import { browserAuth } from '../utils/accounts-access/browserAuth';
import { browserApi } from './browserApi';
import { pageIO, views } from '../components/projects-sessions/HubRootPage.views';
import { loadView } from '../../../engine/src/lib/development-tooling/pageActions';
import { readHome } from '../components/projects-sessions/hubHomeClient';

const workspace = new Set(['/', '/settings', '/tasks', '/reminders', '/projects']);
export const load = (async ({ route, url, fetch, setHeaders }) => {
	if (!route.id || !workspace.has(route.id)) return { initial: null };
	setHeaders({ 'cache-control': 'private, no-store' });
	const requested = url.searchParams.get('page') ?? (route.id.slice(1) || 'home');
	const page = Object.hasOwn(registry.pages, requested) ? requested : '';
	const api = browserApi((path, init) =>
		fetch(path, { headers: init?.headers, redirect: 'manual', credentials: 'same-origin' })
	);
	const initial = await serverPage(page, browserAuth(api).status, (key) =>
		readHome(api, key)
	).catch(() => null);
	const plan = Object.hasOwn(views.pages, page) ? views.pages[page] : undefined;
	if (!plan || !initial?.home?.granted) return { initial, view: null };
	const data = await loadView(page, plan, pageIO(api)).catch(() => null);
	return { initial, view: data && { page, actor: initial.status.actor!.id, data } };
}) satisfies LayoutServerLoad;
