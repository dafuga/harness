import { json } from '@sveltejs/kit';
import { readLiveProjectParts } from '../../../lib/explorer/readLiveProjectParts';

/** Thin bare-bones SvelteKit route delegating Explore live project parts to ExplorerFactory. */
export function GET(): Response {
	const snapshot = readLiveProjectParts();
	return json(snapshot, {
		headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }
	});
}
