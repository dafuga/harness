import { expect, test } from 'vitest';
import { trackerJobsLease } from '../../../src/services/projects-sessions/tracker-node-service/trackerJobsLease';
import { runMacStartPermits } from '../../../src/services/projects-sessions/tracker-node-service/trackerMacStartPermits';
import { authority, synced } from '../../support/trackerJobsAuthority';

test('MOCK job-fence and starts-relay use bounded hub request timeouts', async () => {
	const hub = authority(Date.now);
	const data = await synced(Date.now);
	const controller = new AbortController();
	try {
		const lease = trackerJobsLease(data.runtime, hub.link, Date.now, ['starts']);
		const term = (await lease.refresh(controller.signal))!;
		const fenceCall = hub.link.transport.mock.calls.find(
			([req]) => req.pathAndQuery === '/sync/job-fence'
		);
		expect(fenceCall?.[0].timeoutMs).toBeLessThanOrEqual(5_000);

		const pollTimeouts: Array<{ timeoutMs: number; waitMs: number }> = [];
		const link = {
			...hub.link,
			async transport(req: Parameters<typeof hub.link.transport>[0]) {
				if (req.pathAndQuery === '/sync/starts/poll') {
					pollTimeouts.push({
						timeoutMs: req.timeoutMs,
						waitMs: JSON.parse(req.body ?? '{}').waitMs
					});
					return { active: false, requests: [] };
				}
				return hub.link.transport(req);
			}
		};
		const runtime = {
			...data.runtime,
			permitAutomatic: () => false
		} as typeof data.runtime;
		await runMacStartPermits(data.runtime, runtime, { link, owner: lease.owner, term }, () => {});
		expect(pollTimeouts).toHaveLength(1);
		expect(pollTimeouts[0].waitMs).toBeLessThanOrEqual(5_000);
		expect(pollTimeouts[0].timeoutMs).toBeLessThanOrEqual(8_000);
	} finally {
		controller.abort();
		await data.close();
	}
});
