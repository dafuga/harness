import { expect, test } from 'vitest';
import { fixture, noon } from './support/jobWorker';
import { syntheticModelStatusMarkdowns } from './support/modelStatusFixture';
const draft = '/sync/outgoing-drafts';
const model = '/sync/model-status';
const phone = '/phone-replica/v1?scope=' + 'a'.repeat(64);

test.each(['test', 'live'])(
	'MOCK %s real entry enforces ownership and scoped authentication across merged routes',
	async (environment) => {
		const { mf, call, enable } = await fixture(environment);
		try {
			expect((await mf.dispatchFetch('http://localhost' + draft)).status).toBe(401);
			for (const path of [draft, model, phone]) expect((await call(path)).status, path).toBe(503);
			for (const job of ['drafts', 'model-status', 'phone-replica']) await enable(job);
			expect((await call(draft)).status).toBe(200);
			expect((await call('/sync/owner/outgoing-drafts')).status).toBe(403);
			expect((await call(phone)).status).toBe(200);
			expect((await call(model)).status).toBe(200);
			const update = {
				markdown: syntheticModelStatusMarkdowns.neonWithRules,
				operation: 'mock-publish',
				expected_version: 0,
				set_at: noon
			};
			expect((await call(model, { ...update, generation: 0 })).status).toBe(409);
			expect((await call(model, { ...update, expected_version: 1 })).status).toBe(409);
			expect(await (await call(model, update)).json()).toMatchObject({ replayed: false });
			expect(await (await call(model, update)).json()).toMatchObject({ replayed: true });
			expect((await call(model + '/route', { task_type: 'simple' })).status).toBe(200);
			expect(await (await call('/sync/pull?since=0')).json()).toHaveProperty(
				'due_policy.task_table'
			);
			await call('/admin/job-owner', { job: 'drafts', generation: 1, owner: 'mac' });
			expect((await call(draft)).status).toBe(503);
			await call('/admin/revoke', { node: 'primary' });
			expect((await call(phone)).status).toBe(401);
		} finally {
			await mf.dispose();
		}
	}
);

test.each(['test', 'live'])(
	'MOCK %s scheduled trigger dispatches jobs and writes a verified local R2 backup only after selection',
	async (environment) => {
		const { mf, call, enable } = await fixture(environment);
		try {
			const hlc = '001700000000000-000001-primary';
			const op = {
				hlc,
				op_id: hlc,
				item_id: 'expired',
				node: 'primary',
				fields: { status: 'ignored', ignored_until: '2020-01-01' }
			};
			expect((await call('/sync/push', { node: 'primary', ops: [op] })).status).toBe(200);
			const journal = async () => (await call('/sync/pull?since=0')).json();
			const worker = await mf.getWorker();
			expect(await worker.scheduled()).toMatchObject({ outcome: 'ok' });
			expect(await journal()).toMatchObject({ max: 1 });
			expect((await call('/admin/backup/status')).status).toBe(503);
			for (const job of ['backup', 'reviews', 'ignore-expiry']) await enable(job);
			expect(await worker.scheduled()).toMatchObject({ outcome: 'ok' });
			expect(await journal()).toMatchObject({ max: 2, ops: [{}, { fields: { status: 'open' } }] });
			expect(await worker.scheduled()).toMatchObject({ outcome: 'ok' });
			expect(await journal()).toMatchObject({ max: 2 });
			const verify = () => call('/admin/backup/verify', { cadence: 'hourly' });
			expect(await (await verify()).json()).toMatchObject({ ok: true });
			expect(await (await call('/admin/backup/run', { cadence: 'hourly' })).json()).toMatchObject({
				outcome: { status: 'replayed' }
			});
		} finally {
			await mf.dispose();
		}
	}
);

test('MOCK bindings cannot enable rehearsal on production', async () => {
	const { mf, call, enable, receipts } = await fixture('production');
	try {
		await enable('drafts');
		expect((await call(draft)).status).toBe(404);
		await enable('chief');
		await enable('web-push');
		await (await mf.getWorker()).scheduled();
		await call('/sync/chief/tick', { force_digest: true });
		expect(receipts).toEqual([]);
	} finally {
		await mf.dispose();
	}
});

test('MOCK scheduled jobs persist both due edits and deliver each effect once', async () => {
	const { mf, call, enable, receipts } = await fixture();
	try {
		const due = new Date(noon - 60000).toISOString();
		const ops = [
			{ status: 'ignored', ignored_until: due },
			{ every: '@hourly', every_tz: 'UTC', due },
			{ kind: 'reminder', remind_at: due },
			{ question: 'Synthetic decision?', needs_daniel: 1 }
		].map((fields, i) => {
			const hlc = '001700000000000-00000' + i + '-primary';
			return {
				hlc,
				op_id: hlc,
				node: 'primary',
				item_id: 'fake' + i,
				fields: { title: 'Mock ' + i, status: 'open', ...fields }
			};
		});
		expect((await call('/sync/push', { node: 'primary', ops })).status).toBe(200);
		for (const job of ['chief', 'ignore-expiry', 'recurring', 'reminders', 'web-push'])
			await enable(job);
		const worker = await mf.getWorker();
		for (let i = 0; i < 2; i++) {
			expect(await worker.scheduled()).toMatchObject({ outcome: 'ok' });
			expect((await call('/sync/chief/tick', {})).status).toBe(200);
		}
		expect
			.soft(receipts.filter((r) => r.path === '/chief'))
			.toMatchObject([{ body: { event: 'needs_daniel' } }]);
		expect.soft(receipts.filter((r) => r.path !== '/chief')).toMatchObject([
			{ path: '/recurring', body: { itemId: 'fake1' } },
			{ path: '/reminders', body: { itemId: 'fake2' } },
			{ path: '/web-push', body: { itemIds: ['fake3'] } }
		]);
		expect(await (await call('/sync/pull?since=4')).json()).toMatchObject({
			ops: [
				{ item_id: 'fake0', fields: { status: 'open' } },
				{ item_id: 'fake1', fields: { due: '2036-12-18T13:00:00Z' } }
			]
		});
	} finally {
		await mf.dispose();
	}
});
