import { env } from '$env/dynamic/private';
import type { OwnerHomeSnapshot } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import { hubEnvConfig } from '../../../../configs/development-tooling/hubEnvConfig';
import { syncHubTables } from '../../../../lib/data/SyncHubTablesData';
import { parseHomePayload } from '../../hub-home/homePayload';
import { homeKey } from '../../hub-home/homeStore';
import { overviewSessions } from '../../tracker-overview/trackerOverviewPolicy';
import type { OverviewBucket } from '../../tracker-overview/trackerOverviewCache.types';

const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
const json = (value: unknown, status = 200) => Response.json(value, { status, headers });

export interface SyncHubTablesDeps {
	/** The one account whose Tracker snapshot may be copied; nobody else can write these tables. */
	ownerActorId: string | null;
	db: D1Database | null;
	bucket: OverviewBucket | null;
	resolveOwner: (request: Request) => Promise<string | null>;
}

async function readOwnerSnapshot(
	bucket: OverviewBucket,
	ownerId: string
): Promise<{ snapshot: OwnerHomeSnapshot; receivedAt: number } | null> {
	const stored = await bucket.get(await homeKey(ownerId));
	if (!stored) return null;
	const parsed = JSON.parse(await stored.text()) as { receivedAt?: unknown; snapshot?: unknown };
	if (typeof parsed.receivedAt !== 'number' || !Number.isSafeInteger(parsed.receivedAt)) {
		throw new Error('invalid-snapshot-timestamp');
	}
	const snapshot = parseHomePayload(parsed.snapshot);
	if (!snapshot) throw new Error('invalid-snapshot-payload');
	return { snapshot, receivedAt: parsed.receivedAt };
}

function refuseAccount(actorId: string | null, ownerActorId: string | null): Response | null {
	if (!actorId) return json({ error: 'session-required' }, 401);
	return actorId === ownerActorId ? null : json({ error: 'forbidden' }, 403);
}

export async function serveSyncHubTables(
	request: Request,
	deps: SyncHubTablesDeps
): Promise<Response> {
	if (request.method !== 'POST') return json({ error: 'method-not-allowed' }, 405);
	const expectedOrigin = new URL(request.url).origin;
	if (request.headers.get('origin') !== expectedOrigin) {
		return json({ error: 'origin-denied' }, 403);
	}
	const ownerId = await deps.resolveOwner(request);
	const refusal = refuseAccount(ownerId, deps.ownerActorId);
	if (refusal || !ownerId) return refusal!;
	if (!deps.db || !deps.bucket) return json({ error: 'unavailable' }, 503);
	let loaded: { snapshot: OwnerHomeSnapshot; receivedAt: number } | null;
	try {
		loaded = await readOwnerSnapshot(deps.bucket, ownerId);
	} catch {
		return json({ error: 'sync-source-failed' }, 502);
	}
	if (!loaded) {
		return json(
			{
				syncedAt: 0,
				skipped: true,
				skippedRows: 0,
				tables: {
					hub_tasks: 0,
					hub_needs_you: 0,
					hub_agents: 0,
					hub_reminders: 0,
					hub_plans: 0,
					hub_scheduled: 0,
					hub_quota: 0
				}
			},
			200
		);
	}
	try {
		const result = await syncHubTables(deps.db, ownerId, loaded.snapshot, loaded.receivedAt);
		return json(result, 200);
	} catch {
		return json({ error: 'd1-write-failed' }, 500);
	}
}

export async function handleSyncHubTables(
	request: Request,
	platformEnv?: App.Platform['env']
): Promise<Response> {
	const config = hubEnvConfig({ ...env, ...platformEnv });
	return serveSyncHubTables(request, {
		ownerActorId: config.HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID ?? null,
		db: config.DB ?? null,
		bucket: config.CACHE ?? null,
		resolveOwner: async (req) => {
			const session = await overviewSessions(config)?.resolve(req);
			return session?.actor.id ?? null;
		}
	});
}
