import { env } from 'node:process';
import { expect, test } from 'vitest';
import { nodeSecretEnvKey } from '../src/lib/projects-sessions/auth/trackerSyncAuth';
import {
	createModelStatusSpoke,
	modelStatusFixture,
	syntheticModelStatusMarkdowns,
	type SignedHubCall
} from './support/modelStatusFixture';

const adminToken = 'synthetic-model-status-admin-token-32b';
const secrets = {
	'daniel-primary-mbp': 'synthetic-secret-primary-mac-32bytes-ok',
	'harbor-mbp-2': 'synthetic-secret-harbor-mbp2-32bytes-ok',
	dcnuc3: 'synthetic-secret-dcnuc3-node-32bytes-ok'
} as const;

const nodeSecretsEnv = Object.fromEntries(
	Object.entries(secrets).map(([node, secret]) => [nodeSecretEnvKey(node), secret])
);

const postStatus = (body: unknown, node?: string, secret?: string): SignedHubCall => ({
	method: 'POST',
	path: '/sync/model-status',
	node,
	secret,
	body
});

async function assertNativeRoutes(call: (req: SignedHubCall) => Promise<Response>) {
	const checks = [
		{ query: { task_type: 'coordinator' }, model: 'opus', effort: 'high' },
		{ query: { task_type: 'design' }, model: 'sonnet', effort: 'medium' },
		{ query: { task_type: 'deploy', project: 'BuildFlexity' }, model: 'opus', effort: 'high' },
		{ query: { task_type: 'deploy', project: 'harness' }, model: 'sonnet', effort: 'high' },
		{ query: { task_type: 'simple' }, model: 'haiku', effort: 'low' },
		{ query: { task_type: 'default' }, model: 'gemini-4-neon', effort: 'medium' }
	];
	for (const check of checks) {
		const res = await call({
			method: 'POST',
			path: '/sync/model-status/route',
			node: 'harbor-mbp-2',
			secret: secrets['harbor-mbp-2'],
			body: check.query
		});
		expect(res.status).toBe(200);
		expect(await res.json()).toMatchObject({
			decision: { model: check.model, effort: check.effort, version: 1 }
		});
	}
}

async function assertInvalidUpdatesRejected(call: (req: SignedHubCall) => Promise<Response>) {
	const astra = syntheticModelStatusMarkdowns.astraDefault;
	const nucPost = (body: unknown) => postStatus(body, 'dcnuc3', secrets.dcnuc3);
	const cases: Array<[SignedHubCall, number]> = [
		[nucPost({ markdown: syntheticModelStatusMarkdowns.malformedEmpty, operation: 'bad-md' }), 400],
		[nucPost({ table: { defaultAstra: true, rogue: 'no' }, operation: 'bad-key' }), 400],
		[nucPost({ markdown: astra, set_at: 1_766_000_010_000, operation: 'stale-ts' }), 409],
		[
			nucPost({ markdown: astra, set_at: 1_766_000_020_000, version: 1, operation: 'stale-v' }),
			409
		],
		[postStatus({ markdown: astra, operation: 'no-auth' }), 401],
		[
			postStatus(
				{ markdown: astra, operation: 'bad-hmac' },
				'dcnuc3',
				'wrong-secret-00000000000000000000000'
			),
			401
		],
		[
			postStatus(
				{ markdown: astra, operation: 'forbidden' },
				'harbor-mbp-2',
				secrets['harbor-mbp-2']
			),
			403
		]
	];
	for (const [req, status] of cases) expect((await call(req)).status).toBe(status);
}

async function assertV2Convergence(
	call: (req: SignedHubCall) => Promise<Response>,
	harbor: ReturnType<typeof createModelStatusSpoke>,
	nuc: ReturnType<typeof createModelStatusSpoke>
) {
	const publishV2 = await call(
		postStatus(
			{
				markdown: syntheticModelStatusMarkdowns.emberWithEscapes,
				set_at: 1_766_000_050_000,
				expected_version: 1,
				operation: 'op-ingest-v2'
			},
			'dcnuc3',
			secrets.dcnuc3
		)
	);
	expect(publishV2.status).toBe(200);
	const escapeRoute = await call({
		method: 'POST',
		path: '/sync/model-status/route',
		node: 'dcnuc3',
		secret: secrets.dcnuc3,
		body: { task_type: 'default', title: 'Fix payments webhook', map_work: true }
	});
	expect(await escapeRoute.json()).toMatchObject({ decision: { model: 'opus', effort: 'high' } });
	await harbor.pull();
	await nuc.pull();
	expect(harbor.taskTable()).toMatchObject({
		defaultEmber: true,
		mapEmberEscapes: ['payments', 'migration', 'auth']
	});
	expect(nuc.taskTable()).toEqual(harbor.taskTable());
}

test('production guard refuses model-status mock fixture outside Vitest test mode', () => {
	const previousVitest = env.VITEST;
	try {
		delete env.VITEST;
		expect(() => modelStatusFixture({ mock: true })).toThrow(
			'Model-status MOCK requires Vitest in test mode'
		);
	} finally {
		env.VITEST = previousVitest;
	}
});

async function publishNeonV1(call: (req: SignedHubCall) => Promise<Response>) {
	const res = await call(
		postStatus(
			{
				markdown: syntheticModelStatusMarkdowns.neonWithRules,
				routing: { taskRoutes: { simple: ['haiku:low'] } },
				set_at: 1_766_000_010_000,
				operation: 'op-ingest-v1'
			},
			'dcnuc3',
			secrets.dcnuc3
		)
	);
	expect(res.status).toBe(200);
	const body = (await res.json()) as {
		replayed: boolean;
		record: { version: number; hash: string; table: Record<string, unknown> };
	};
	expect(body.replayed).toBe(false);
	expect(body.record.version).toBe(1);
	return body.record;
}

test('authenticated ingestion, native routing, invalid update rejection, and two-spoke convergence with Mac offline', async () => {
	const fixture = modelStatusFixture({ mock: true });
	const hub = await fixture.startWorker({
		dbId: 'cf-hub-b7-db-1',
		importToken: adminToken,
		nodeSecrets: nodeSecretsEnv,
		macNode: 'daniel-primary-mbp',
		ingestNodes: ['dcnuc3'],
		defaultOwner: 'worker'
	});
	const harbor = createModelStatusSpoke(
		'harbor-mbp-2',
		secrets['harbor-mbp-2'],
		hub.origin,
		1_766_000_000_000
	);
	const nuc = createModelStatusSpoke('dcnuc3', secrets.dcnuc3, hub.origin, 1_766_000_001_000);
	try {
		const v1 = await publishNeonV1(hub.call);
		await assertNativeRoutes(hub.call);
		await assertInvalidUpdatesRejected(hub.call);
		const readAfter = await hub.call({
			method: 'GET',
			path: '/sync/model-status',
			node: 'harbor-mbp-2',
			secret: secrets['harbor-mbp-2']
		});
		expect(await readAfter.json()).toMatchObject({ record: { version: 1, hash: v1.hash } });
		await harbor.pull();
		await nuc.pull();
		expect(harbor.taskTable()).toEqual(v1.table);
		expect(nuc.taskTable()).toEqual(v1.table);
		await assertV2Convergence(hub.call, harbor, nuc);
		expect(fixture.externalCalls).toEqual([]);
		expect(fixture.logs.every((line) => line.startsWith('[MOCK]'))).toBe(true);
	} finally {
		harbor.database.close();
		nuc.database.close();
		await hub.stop();
	}
});
