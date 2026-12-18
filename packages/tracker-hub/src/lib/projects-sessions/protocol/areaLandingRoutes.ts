import type { JobStore } from '../store/jobFence.types';
import type { Decision } from './areaLanding.types';
import type { TrackerHubStore } from '../../../models/projects-sessions/TrackerHub.types';
import { claimAreas, claimsDrained } from './areaLandingClaims';
import { advanceLanding, landingDrained } from './areaLandingQueue';
import { readClaim, readLanding } from './areaLandingInput';
import { trackerHubResponse } from './hubHttp';

function journal(store: TrackerHubStore, id: string, fields: Record<string, unknown>, hlc: string) {
	const node = store.node;
	if (!store.applyOps([{ item_id: id, node, fields, hlc, op_id: hlc }]))
		throw new Error('Duplicate coordination operation');
}

function nextClock(sql: SqlStorage, node: string, now: number) {
	const last = sql
		.exec<{
			hlc: string;
		}>("SELECT hlc FROM ops WHERE hlc GLOB '???????????????-??????-*' ORDER BY hlc DESC LIMIT 1")
		.toArray()[0]?.hlc;
	const millis = Math.max(now, Number(last?.slice(0, 15)) || 0);
	const counter = Number(last?.slice(0, 15)) === millis ? Number(last?.slice(16, 22)) + 1 : 0;
	return (
		String(millis + Math.floor(counter / 1000000)).padStart(15, '0') +
		'-' +
		String(counter % 1000000).padStart(6, '0') +
		'-' +
		node
	);
}

/** Called only after node-scoped authentication and revocation checks. */
export function areaLandingRoutes(store: JobStore, path: string, body: string, peer: string) {
	if (path !== '/sync/area-claim' && path !== '/sync/landing') return;
	const job = path === '/sync/area-claim' ? 'claims' : 'landing';
	const request = job === 'claims' ? readClaim(body, peer) : readLanding(body, peer);
	const result = store.jobs.run(job, (sql, now, generation) => {
		const decision: Decision =
			'areas' in request
				? claimAreas(sql, request)
				: advanceLanding(sql, { ...request, generation }, now);
		if ('fields' in decision && decision.fields) {
			const { fields, ...publicDecision } = decision;
			journal(store, request.id!, fields, nextClock(sql, store.node, now));
			return publicDecision;
		}
		return decision;
	});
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
