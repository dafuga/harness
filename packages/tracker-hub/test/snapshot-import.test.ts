import { expect, test } from 'vitest';
import { startHubWorker } from './support/hubWorkerFixture';

test('admin snapshot preserves source values, projects native records and refuses conflicting retries', async () => {
	const token = 'synthetic-snapshot-token-32-characters';
	const secret = 'synthetic-primary-test-peer-key';
	const hub = await startHubWorker({
		importToken: token,
		nodeSecrets: { TRACKER_NODE_SECRET_ALPHA: secret, TRACKER_JOBS_NODE: 'alpha' }
	});
	const send = (table: string, rows: unknown[], key = token) =>
		hub.fetch('/admin/import/snapshot', {
			method: 'POST',
			headers: { authorization: 'Bearer ' + key },
			body: JSON.stringify({ table, offset: 0, rows, source: 'daniel-primary-mbp' })
		});
	try {
		const items = [{ id: 'i', sensitive: '1', schedule_off: '0', clocks: '{}', updated_at: null }];
		expect((await send('items', items, 'wrong')).status).toBe(401);
		const response = await send('items', items);
		expect(response.status).toBe(200);
		expect(await response.json()).toMatchObject({
			count: 1,
			columns: { sensitive: expect.stringMatching(/^[a-f0-9]{64}$/) }
		});
		expect((await send('items', items)).status).toBe(200);
		expect((await send('items', [{ ...items[0], sensitive: '0' }])).status).toBe(409);
		const [{ state }] = await hub.query<{ state: string }>('SELECT state FROM items');
		expect(JSON.parse(state)).toMatchObject({ sensitive: 1, schedule_off: 0 });
		const claim = {
			id: 'i',
			repo: 'fixture/test',
			node: 'dcnuc3',
			token: 'manual:nuc',
			attempt: 2,
			areas: '["src/a"]'
		};
		for (let i = 0; i < 2; i++)
			expect((await send('tracker_area_claims', [claim])).status).toBe(200);
		expect(
			(
				await hub.fetch('/admin/job-owner', {
					method: 'POST',
					headers: { authorization: 'Bearer ' + token },
					body: JSON.stringify({ job: 'claims', owner: 'worker', generation: 0 })
				})
			).status
		).toBe(200);
		const responseClaim = await hub.send({
			node: 'alpha',
			secret,
			method: 'POST',
			path: '/sync/area-claim',
			text: JSON.stringify({
				id: 'mac',
				repo: claim.repo,
				token: 'manual:mac',
				areas: ['src/a/file']
			})
		});
		expect(await responseClaim.json()).toMatchObject({ allowed: false, holders: ['i'] });
		expect(await hub.query('SELECT * FROM area_claims')).toEqual([claim]);
		expect((await send('runs', [{ id: 17, item_id: 'i', queued_at: 42 }])).status).toBe(200);
		expect(await hub.query('SELECT id,node FROM runs')).toEqual([
			{ id: '17', node: 'daniel-primary-mbp' }
		]);
		const draft = sampleDraft();
		expect((await send('outgoing_drafts', [draft])).status).toBe(200);
		expect(await hub.query('SELECT id,status FROM outgoing_drafts')).toEqual([
			{ id: 'd', status: 'draft' }
		]);
		expect((await send('meta', [{ k: 'large', v: 'v'.repeat(2406702) }])).status).toBe(200);
		expect(await hub.query("SELECT length(v) n FROM meta WHERE k='large'")).toEqual([
			{ n: 2406702 }
		]);
	} finally {
		await hub.stop();
	}
});

function sampleDraft() {
	const message = JSON.stringify({
		account: 'a',
		channel: 'slack',
		to: ['b'],
		cc: [],
		body: 'test'
	});
	return {
		id: 'd',
		itemId: 'i',
		conversationId: 'c',
		by: 'a',
		at: 1,
		message,
		revision: 1,
		status: 'draft',
		delivery: 'idle',
		updatedBy: 'a',
		updatedAt: 1,
		receipt: null,
		attempt: null
	};
}
