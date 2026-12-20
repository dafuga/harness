import type { JobStore } from '../store/jobFence.types';
import { placeStarts } from '../store/startPlacement';
import { coordinationDrained } from './areaLandingRoutes';
import type { HubCaller } from './hubGate.types';
import { trackerHubResponse } from './hubHttp';
import { parseBody, recordMachineReport } from './hubRoutes';

/** Dispatch computer operations after Worker authentication and the post-body revocation check. */
export class ComputersServerFactory {
	constructor(private readonly store: JobStore) {}

	handle(
		{ path, body, peer }: { path: string; body: string; peer: string | null },
		caller: HubCaller
	): Response | undefined {
		if (path === '/admin/job-owner') {
			if (caller.verified !== 'admin') return trackerHubResponse(401, { error: 'unauthorized' });
			return trackerHubResponse(200, this.store.jobs.select(parseBody(body), coordinationDrained));
		}
		if (path !== '/sync/machine' && path !== '/sync/job-fence') return;
		if (!peer || caller.verified !== 'node')
			return trackerHubResponse(401, { error: 'unauthorized' });
		if (path === '/sync/machine') return this.machine(body, peer, caller.key);
		return trackerHubResponse(200, this.store.jobs.request(peer, parseBody(body), this.store.dbId));
	}

	private machine(body: string, peer: string, key: string) {
		const store = this.store;
		const input = parseBody(body);
		const response = recordMachineReport(store, input, peer);
		const { sample } = input;
		if (sample) {
			store.jobs.run('starts', (sql, now) => {
				sql.exec(
					"INSERT INTO start_peers(node,fingerprint,sample,received) VALUES (?,?,?,?) ON CONFLICT(node) DO UPDATE SET fingerprint=excluded.fingerprint,sample=excluded.sample,received=excluded.received WHERE json_extract(excluded.sample,'$.at') >= json_extract(start_peers.sample,'$.at') OR json_extract(start_peers.sample,'$.at') IS NULL",
					peer,
					key,
					JSON.stringify({ ...sample, node: peer }),
					now
				);
			});
			placeStarts(store);
		}
		return response;
	}
}
