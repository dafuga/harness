import { readLiveProjectParts } from '../../lib/explorer/readLiveProjectParts';

/** Thin bare-bones SvelteKit loader delegating Explore data to ExplorerFactory's live reader. */
export function load({ url }: { url: URL }) {
	const tabParam = url.searchParams.get('tab');
	const initialTab: 'pages' | 'components' | 'factories' =
		tabParam === 'pages' || tabParam === 'components' ? tabParam : 'factories';
	return {
		snapshot: readLiveProjectParts(),
		initialTab
	};
}
