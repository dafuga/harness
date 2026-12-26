// @harness-uid u_l6xawixdbx
import {
	d1Records,
	databasePlan
} from '../../../../engine/src/lib/development-tooling/recordEvents';
import database from '../../../../../designs/database.json';
import { recordFactories } from '../../routes/api/hub-home/SyncServerFactory.recordFactories';
import { deliverAccountNotice } from '../../routes/api/sync/syncAccount';

export function hubRecords(
	db: D1Database,
	accounts: DurableObjectNamespace | null | undefined,
	plan: { version: number; fields: object[]; triggers: object[] }
) {
	return d1Records(
		db,
		plan,
		recordFactories((account) => deliverAccountNotice(accounts, account, 'home'))
	);
}

// Pages handles requests. This companion Worker has no HTTP route.
export function recordWorker(raw: Parameters<typeof hubRecords>[2]) {
	const plan = databasePlan(raw);
	return {
		async scheduled(
			_event: unknown,
			env: { DB: D1Database; ACCOUNT_SYNC: DurableObjectNamespace }
		) {
			if (!plan.triggers.length) return;
			// Leave room for the lease, relay call and acknowledgement for each event.
			await hubRecords(env.DB, env.ACCOUNT_SYNC, plan).dispatch(15);
		}
	};
}
export default recordWorker(database);
