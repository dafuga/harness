import type { JobStore } from '../store/jobFence.types';
import { MergesServerFactory } from './MergesServerFactory';
import { claimsDrained } from './areaLandingClaims';
import { landingDrained } from './areaLandingQueue';
import { respond } from '@dafuga01/factory-runtime/modules/respond';

const { json, refuse } = respond({
	refusals: { unavailable: [503, 'Coordination authority unavailable'] }
});

/** Called only after node-scoped authentication and revocation checks. */
export function areaLandingRoutes(store: JobStore, path: string, body: string, peer: string) {
	if (path !== '/sync/area-claim' && path !== '/sync/landing') return;
	const result = MergesServerFactory(store, path, body, peer);
	return result ? json(result) : refuse('unavailable');
});

/** Called only after node-scoped authentication and revocation checks. */
export function areaLandingRoutes(store: JobStore, path: string, body: string, peer: string) {
	if (path !== '/sync/area-claim' && path !== '/sync/landing') return;
	const result = MergesServerFactory(store, path, body, peer);
	return result
		? trackerHubResponse(200, result)
		: trackerHubResponse(503, { error: 'Coordination authority unavailable' });
}

/** The Mac cannot reconcile a live Worker ticket or implicitly inherit a claim. */
export function coordinationDrained(sql: SqlStorage, job: string) {
	if (job === 'claims') return claimsDrained(sql);
	if (job === 'landing') return landingDrained(sql);
	return true;
}
