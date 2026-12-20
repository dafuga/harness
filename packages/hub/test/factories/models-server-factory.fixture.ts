import { DatabaseSync } from 'node:sqlite';
import { onTestFinished } from 'vitest';
import { TrackerSyncAuth } from '../../../tracker-hub/src/lib/projects-sessions/auth/trackerSyncAuth';
import {
	ModelStatusFenceStore,
	ModelStatusSqlStore
} from '../../../tracker-hub/src/lib/projects-sessions/model-status';
import { ModelsServerFactory } from '../../src/lib/factories/ModelsServerFactory';

export const NOW = 1_766_000_000_000;
export const KEY = 'synthetic-models-hmac-key-32byte!';
export const ADMIN = 'synthetic-models-admin-token-32b!';

export function makeFixture() {
	let now = NOW;
	const db = new DatabaseSync(':memory:');
	onTestFinished(() => db.close());
	const sql = {
		exec(query: string, ...args: unknown[]) {
			if (!args.length && /^\s*CREATE\b/i.test(query)) {
				db.exec(query);
				return { toArray: () => [], one: () => ({ n: 0 }) };
			}
			const rows = db.prepare(query).all(...(args as never[]));
			return { toArray: () => rows, one: () => rows[0] };
		}
	};
	const storage = {
		sql,
		transactionSync: <T>(fn: () => T) => fn()
	} as unknown as DurableObjectStorage;
	const store = new ModelStatusSqlStore(storage, () => now);
	const fence = new ModelStatusFenceStore(storage, { now: () => now });
	fence.switchOwner({ job: 'model-status', owner: 'worker', generation: 0 });
	const auth = new TrackerSyncAuth(KEY);
	const factory = new ModelsServerFactory({
		store,
		fence,
		dbId: 'db-models',
		maxSeq: () => 0,
		now: () => now,
		macNode: 'daniel-primary-mbp',
		ingestNodes: ['dcnuc3'],
		auth,
		adminToken: ADMIN
	});
	const call = async (
		method: string,
		path: string,
		peer: string,
		opts: { payload?: unknown; authHdr?: string } = {}
	) => {
		const body = opts.payload === undefined ? '' : JSON.stringify(opts.payload);
		const authorization =
			opts.authHdr ?? (await auth.authorizationHeader({ method, pathAndQuery: path, body }, now));
		const request = new Request(`https://hub.example.test${path}`, {
			method,
			headers: { authorization, 'content-type': 'application/json' },
			...(method === 'GET' ? {} : { body })
		});
		return factory.serve({ request, peer, body });
	};
	return { factory, auth, call, advance: (ms: number) => (now += ms) };
}
