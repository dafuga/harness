import type { JobStore } from '../store/jobFence.types';
import type { Decision } from './areaLanding.types';
import type { TrackerHubStore } from '../../../models/projects-sessions/TrackerHub.types';
import { claimAreas } from './areaLandingClaims';
import { advanceLanding } from './areaLandingQueue';
import { readClaim, readLanding } from './areaLandingInput';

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

/** Run a validated coordination operation under the authenticated peer's job fence. */
export function MergesServerFactory(
	store: JobStore,
	path: '/sync/area-claim' | '/sync/landing',
	body: string,
	peer: string
) {
	const job = path === '/sync/area-claim' ? 'claims' : 'landing';
	const request = job === 'claims' ? readClaim(body, peer) : readLanding(body, peer);
	return store.jobs.run(job, (sql, now, generation) => {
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
}
