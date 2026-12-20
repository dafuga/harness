import { error, type RequestEvent } from '@sveltejs/kit';
import { projectCatalog, explorerAllowed } from '../../lib/factories/serveExploreApi';

export async function load(event: RequestEvent) {
	if (!(await explorerAllowed(event))) error(404);
	event.setHeaders({ 'cache-control': 'private, no-store' });
	const { url } = event;

	const tabParam = url.searchParams.get('tab');
	const initialTab: 'pages' | 'components' | 'factories' =
		tabParam === 'pages' || tabParam === 'components' ? tabParam : 'factories';
	return {
		snapshot: projectCatalog(),
		initialTab
	};
}
