import { expect, test } from 'vitest';
import { startHubWorker, type HubWorkerFixture } from './support/hubWorkerFixture';
import { phaseFiveFixture } from './support/phaseFiveFixture';

const importToken = 'mock-admin';
const secret = 'mock-primary';
const owner = '11111111-1111-4111-8111-111111111111';
const options = {
	importToken,
	dbId: 'mock-db',
	nodeSecrets: { TRACKER_JOBS_NODE: 'primary', TRACKER_NODE_SECRET_PRIMARY: secret }
};

function client(hub: HubWorkerFixture, job: string) {
	const select = async (owner: string, generation: number) =>
		(
			await hub.fetch('/admin/job-owner', {
				method: 'POST',
				headers: { authorization: 'Bearer ' + importToken },
				body: JSON.stringify({ job, owner, generation })
			})
		).json();
	const lease = async (action: string, generation: number, operation: string, extra = {}) =>
		(
			await hub.send({
				method: 'POST',
				node: 'primary',
				secret,
				path: '/sync/job-fence',
				text: JSON.stringify({
					job,
					action,
					generation,
					operation,
					owner,
					db_id: options.dbId,
					cursor: 0,
					...extra
				})
			})
		).json();
	return { select, lease };
}

test('MOCK independent jobs, caught-up owner, replay, renewal and handoff in both directions', async () => {
	const fixture = phaseFiveFixture({ mock: true });
	const hub = await startHubWorker(options);
	try {
		const { select, lease } = client(hub, 'starts');
		const other = client(hub, 'reviews');
		const denied = { allowed: false };
		expect(await lease('acquire', 0, 'disabled')).toMatchObject(denied);
		expect(await select('mac', 0)).toMatchObject({ allowed: true, generation: 1 });
		expect(await lease('acquire', 1, 'stale', { db_id: 'old' })).toMatchObject(denied);
		expect(await lease('acquire', 1, 'ahead', { cursor: 1 })).toMatchObject(denied);
		expect(await lease('acquire', 1, 'first')).toMatchObject({ allowed: true, generation: 2 });
		expect(await lease('renew', 2, 'wrong', { owner: crypto.randomUUID() })).toMatchObject(denied);
		expect(await lease('renew', 2, 'renew')).toMatchObject({ allowed: true });
		expect(await lease('renew', 2, 'renew')).toMatchObject(denied);
		expect(await select('worker', 2)).toMatchObject(denied);
		await other.select('mac', 0);
		expect(await other.lease('acquire', 1, 'first')).toMatchObject({ allowed: true });
		expect(await lease('record', 2, 'effect', { result: 'sent' })).toMatchObject({ allowed: true });
		expect(await lease('record', 2, 'effect', { result: 'changed' })).toMatchObject({
			...denied,
			result: 'sent'
		});
		expect(await lease('release', 2, 'release')).toMatchObject({ allowed: true });
		expect(await select('worker', 2)).toMatchObject({ allowed: true, generation: 3 });
		expect(await lease('record', 2, 'late', { result: 'bad' })).toMatchObject(denied);
		expect(await other.lease('renew', 2, 'next')).toMatchObject({ allowed: true });
		expect(await select('mac', 3)).toMatchObject({ allowed: true, generation: 4 });
		expect(await lease('acquire', 4, 'reverse')).toMatchObject({ allowed: true, generation: 5 });
		expect(await lease('record', 5, 'effect', { result: 'again' })).toMatchObject({
			...denied,
			result: 'sent'
		});
		expect(fixture.effects).toHaveLength(0);
	} finally {
		await hub.stop();
	}
});
