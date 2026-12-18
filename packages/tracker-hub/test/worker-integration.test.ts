import { build } from 'esbuild';
import { Miniflare } from 'miniflare';
import { expect, test } from 'vitest';
import { TrackerSyncAuthService } from '../../../src/services/networking-security/TrackerSyncAuthService';
import { syntheticModelStatusMarkdowns } from './support/modelStatusFixture';

const secret = 'mock-scoped-primary';
const draft = '/sync/outgoing-drafts';
const model = '/sync/model-status';
const phone = '/phone-replica/v1?scope=' + 'a'.repeat(64);

async function createWorker(environment: string) {
	const result = await build({
		entryPoints: ['src/index.ts'],
		bundle: true,
		format: 'esm',
		platform: 'neutral',
		external: ['cloudflare:workers'],
		write: false
	});
	return new Miniflare({
		cf: false,
		host: '127.0.0.1',
		workers: [
			{
				config: {
					name: 'hub',
					compatibilityDate: '2026-10-12',
					manifest: {
						mainModule: 'index.js',
						modules: { 'index.js': { type: 'esm', contents: result.outputFiles[0].text } }
					},
					env: {
						TRACKER_HUB: { type: 'durable-object', worker: 'hub', exportName: 'TrackerHubObject' },
						TRACKER_BACKUPS: { type: 'r2', name: 'mock-backup' },
						TRACKER_ENV: { type: 'text', value: environment },
						TRACKER_HUB_DO_NAME: { type: 'text', value: 'workers-dev-test' },
						TRACKER_JOBS_NODE: { type: 'text', value: 'primary' },
						TRACKER_NODE_SECRET_PRIMARY: { type: 'text', value: secret },
						TRACKER_HUB_IMPORT_TOKEN: { type: 'text', value: 'mock-admin' }
					},
					exports: { TrackerHubObject: { type: 'durable-object', storage: 'sqlite' } }
				}
			}
		]
	});
}
async function fixture(environment = 'test') {
	const mf = await createWorker(environment);
	const call = async (path: string, input?: unknown) => {
		const body = JSON.stringify(input);
		const method = body ? 'POST' : 'GET';
		const authorization = path.startsWith('/admin/')
			? 'Bearer mock-admin'
			: new TrackerSyncAuthService(secret).authorizationHeader(
					{ method, pathAndQuery: path, body },
					Date.now()
				);
		return mf.dispatchFetch('http://localhost' + path, {
			method,
			body,
			headers: { authorization, 'x-tracker-node': 'primary' }
		});
	};
	async function enable(job: string) {
		expect(
			await (await call('/admin/job-owner', { job, generation: 0, owner: 'worker' })).json()
		).toMatchObject({ allowed: true });
	}
	return { mf, call, enable };
}

test('MOCK real entry enforces ownership and scoped authentication across merged routes', async () => {
	const { mf, call, enable } = await fixture();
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
			set_at: Date.now()
		};
		expect((await call(model, { ...update, generation: 0 })).status).toBe(409);
		expect((await call(model, { ...update, expected_version: 1 })).status).toBe(409);
		expect(await (await call(model, update)).json()).toMatchObject({ replayed: false });
		expect(await (await call(model, update)).json()).toMatchObject({ replayed: true });
		expect((await call(model + '/route', { task_type: 'simple' })).status).toBe(200);
		expect(await (await call('/sync/pull?since=0')).json()).toHaveProperty('due_policy.task_table');
		await call('/admin/job-owner', { job: 'drafts', generation: 1, owner: 'mac' });
		expect((await call(draft)).status).toBe(503);
		await call('/admin/revoke', { node: 'primary' });
		expect((await call(phone)).status).toBe(401);
	} finally {
		await mf.dispose();
	}
});

test('MOCK scheduled trigger dispatches jobs and writes a verified local R2 backup only after selection', async () => {
	const { mf, call, enable } = await fixture();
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
		await worker.scheduled();
		expect(await journal()).toMatchObject({ max: 1 });
		expect((await call('/admin/backup/status')).status).toBe(503);
		for (const job of ['backup', 'reviews', 'ignore-expiry']) await enable(job);
		await worker.scheduled();
		expect(await journal()).toMatchObject({ max: 2, ops: [{}, { fields: { status: 'open' } }] });
		await worker.scheduled();
		expect(await journal()).toMatchObject({ max: 2 });
		const verify = () => call('/admin/backup/verify', { cadence: 'hourly' });
		expect(await (await verify()).json()).toMatchObject({ ok: true });
		expect(await (await call('/admin/backup/run', { cadence: 'hourly' })).json()).toMatchObject({
			outcome: { status: 'replayed' }
		});
	} finally {
		await mf.dispose();
	}
});

test('MOCK bindings cannot enable rehearsal on production', async () => {
	const { mf, call, enable } = await fixture('production');
	try {
		await enable('drafts');
		expect((await call(draft)).status).toBe(404);
	} finally {
		await mf.dispose();
	}
});
