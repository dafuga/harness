import { DatabaseSync } from 'node:sqlite';
import { onTestFinished } from 'vitest';
import { TrackerSyncAuth } from '../../../tracker-hub/src/lib/projects-sessions/auth/trackerSyncAuth';
import { ChiefAlertsService } from '../../../tracker-hub/src/lib/projects-sessions/chief/ChiefAlertsService';
import { JobFence } from '../../../tracker-hub/src/lib/projects-sessions/store/jobFence';
import { initializeTrackerHub } from '../../../tracker-hub/src/lib/projects-sessions/store/trackerHubSchema';
import { DecisionsServerFactory } from '../../src/lib/factories/DecisionsServerFactory';

export const NOW = 1_766_000_000_000;
export const KEY = 'synthetic-decisions-hmac-key-32b!';
export const OTHER_KEY = 'synthetic-second-computer-key-32!';
export const SHARED_KEY = 'synthetic-shared-sync-secret-32b!';

/** One computer on KEY, `unkeyed` on the shared secret, every other on OTHER_KEY. */
const secrets: Record<string, string> = { dcnuc3: KEY, unkeyed: SHARED_KEY };

function makeStorage() {
	const db = new DatabaseSync(':memory:');
	onTestFinished(() => db.close());
	const sql = {
		exec(query: string, ...args: unknown[]) {
			if (!args.length && /^\s*(?:CREATE|INSERT|UPDATE)\b/i.test(query)) {
				db.exec(query);
				return { toArray: () => [], one: () => ({ n: 0 }) };
			}
			const rows = db.prepare(query).all(...(args as never[]));
			return { toArray: () => rows, one: () => rows[0] };
		}
	};
	let alarm: number | null = null;
	const storage = {
		sql,
		transactionSync: <T>(fn: () => T) => fn(),
		getAlarm: async () => alarm,
		setAlarm: async (at: number) => {
			alarm = at;
		}
	} as unknown as DurableObjectStorage;
	initializeTrackerHub(storage, 'decisions-test-db', NOW);
	return { db, storage };
}

export function makeFixture(owner: 'worker' | 'mac' | 'off' = 'worker') {
	const { db, storage } = makeStorage();
	const auth = new TrackerSyncAuth(KEY);
	const fence = new JobFence(storage, () => NOW);
	if (owner !== 'off') fence.select({ job: 'chief', owner, generation: 0 });
	const chief = new ChiefAlertsService({
		storage,
		node: 'dcnuc3',
		now: () => NOW,
		config: { digestIntervalMs: 60_000, retryMs: 5_000, timeoutMs: 2_000 },
		fetchImpl: async () => new Response('ok', { status: 200 })
	});
	const revoked = new Set<string>();
	const keys = {
		authFor: (peer: string) => {
			const secret = secrets[peer] ?? OTHER_KEY;
			return { auth: new TrackerSyncAuth(secret), scoped: secret !== SHARED_KEY, secret };
		},
		isRevoked: (key: string) => revoked.has(key)
	};
	const factory = new DecisionsServerFactory({
		chief,
		...keys,
		allowedPeers: ['dcnuc3', 'daniel-primary-mbp'],
		now: () => NOW
	});
	db.prepare(
		'INSERT INTO chief_inbox(id, kind, item_id, payload, created_at) VALUES (?, ?, ?, ?, ?)'
	).run('row-1', 'needs_daniel', 'task-1', JSON.stringify({ title: 'Approve cutover' }), NOW);
	const call = async (
		method: string,
		pathAndQuery: string,
		peer: string,
		opts: { body?: string; sig?: string } = {}
	) => {
		const body = opts.body ?? '';
		const authorization =
			opts.sig ?? (await auth.authorizationHeader({ method, pathAndQuery, body }, NOW));
		const request = new Request(`https://hub.example.test${pathAndQuery}`, {
			method,
			headers: { authorization, 'content-type': 'application/json' },
			...(method === 'GET' ? {} : { body })
		});
		return factory.serve({ request, peer, body });
	};
	return { factory, auth, call, chief, revoked, keys };
}
