import type { D1Database } from '@cloudflare/workers-types';
import { serveCloudGrant } from './serveCloudGrant';
import type { HubApiFactoryEvent } from './hubApiFactoryDispatch.types';

/** Duet TEST only. A missing lease can never fall through to the personal device pins. */
export async function serveTestGrant(event: HubApiFactoryEvent) {
	const run = event.request.headers.get('X-Harness-Profile-Test');
	if (run === null) return serveCloudGrant(event);
	const bindings = testBindings(event);
	const db = bindings?.PROFILE_TEST;
	const denied = () => Response.json({ error: 'unavailable' }, { status: 403 });
	if (!db || !/^[a-f0-9]{32}$/.test(run)) return denied();
	const row = await db
		.prepare(
			'SELECT signing,decision,seed FROM profile_lease WHERE slot=1 AND run=? AND deadline>?'
		)
		.bind(run, Date.now())
		.first<{ signing: string; decision: string; seed: string }>();
	if (!row?.signing || !row.decision) return denied();
	// No production seed, access material, Tracker or other bindings enter this scope.
	const env = {
		CLOUD_GRANTS: db,
		HARNESS_CLOUD_DEVICE_KEY: row.signing,
		HARNESS_CLOUD_PHONE_KEY: row.decision,
		CLOUD_GRANT_SEED: row.seed,
		HARNESS_ENVIRONMENT: 'local' as const
	};
	return serveCloudGrant({ ...event, platform: { env } });
}

function testBindings(event: HubApiFactoryEvent) {
	const bindings = event.platform?.env as
		| { PROFILE_TEST?: D1Database; CLOUD_GRANTS?: D1Database; TRACKER_ENV?: string }
		| undefined;

	if (
		!bindings ||
		bindings.PROFILE_TEST === bindings.CLOUD_GRANTS ||
		bindings.TRACKER_ENV !== 'test'
	)
		return null;
	return bindings;
}
