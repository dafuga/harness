import { expect, test } from 'vitest';
import { TrackerSyncAuthService } from '../../../src/services/networking-security/TrackerSyncAuthService';
import { startHubWorker, type HubWorkerFixture } from './support/hubWorkerFixture';

const sharedSecret = 'synthetic-shared-hub-secret-for-tests-32b';
const operation = {
	op_id: 'spoke:1',
	item_id: 'item-1',
	fields: { title: 'Fixture task', status: 'open' },
	hlc: '001700000000000-000000-fixture-spoke',
	node: 'fixture-spoke'
};

async function expectJson(response: Response, status: number, expected: unknown) {
	expect(response.status).toBe(status);
	expect(response.headers.get('content-type')).toBe('application/json');
	expect(await response.json()).toEqual(expected);
}

test('authorization rejects tampered target, body, method, expired timestamp, and bad HMAC', async () => {
	const hub = await startHubWorker({
		node: 'fixture-hub',
		dbId: 'fixture-db',
		syncSecret: sharedSecret
	});
	try {
		await assertBadSignaturesRefused(hub);
	} finally {
		await hub.stop();
	}
});

test('per-node HMAC secrets isolate nodes and enforce node-scoped pushes', async () => {
	const nucSecret = 'synthetic-dedicated-dcnuc3-secret-32b';
	const hub = await startHubWorker({
		node: 'fixture-hub',
		dbId: 'fixture-db',
		syncSecret: sharedSecret,
		nodeSecrets: { TRACKER_NODE_SECRET_DCNUC3: nucSecret }
	});
	try {
		await assertNodeIsolation(hub, nucSecret);
		await assertNodeScopedPush(hub, nucSecret);
	} finally {
		await hub.stop();
	}
});

async function assertBadSignaturesRefused(hub: HubWorkerFixture) {
	const auth = new TrackerSyncAuthService(sharedSecret);
	const now = Date.now();
	const pullPath = '/sync/pull?since=0&fixture=%2f';
	const pullAuth = auth.authorizationHeader({ method: 'GET', pathAndQuery: pullPath }, now);
	const pushAuth = auth.authorizationHeader(
		{ method: 'POST', pathAndQuery: '/sync/push', body: '{}' },
		now
	);
	const expiredAuth = auth.authorizationHeader(
		{ method: 'GET', pathAndQuery: '/sync/health' },
		now - 300_001
	);
	const badRequests: Array<[string, RequestInit]> = [
		['/sync/pull?fixture=%2f&since=0', { method: 'GET', headers: { authorization: pullAuth } }],
		['/sync/pull?since=0&fixture=%2F', { method: 'GET', headers: { authorization: pullAuth } }],
		['/sync/push', { method: 'GET', headers: { authorization: pushAuth } }],
		['/sync/push', { method: 'POST', headers: { authorization: pushAuth }, body: '{ }' }],
		['/sync/health', { method: 'GET', headers: { authorization: expiredAuth } }],
		['/sync/pull?since=0', { method: 'GET', headers: { 'x-tracker-node': 'fixture-spoke' } }]
	];
	for (const [path, init] of badRequests) {
		await expectJson(await hub.fetch(path, init), 401, { error: 'unauthorized' });
	}
	await expectJson(
		await hub.fetch(pullPath, { method: 'GET', headers: { authorization: pullAuth } }),
		200,
		{ ops: [], last: 0, max: 0, db_id: 'fixture-db', hub: 'fixture-hub' }
	);
}

async function assertNodeIsolation(hub: HubWorkerFixture, nucSecret: string) {
	await expectJson(
		await hub.send({
			method: 'GET',
			path: '/sync/pull?since=0',
			node: 'dcnuc3',
			secret: sharedSecret
		}),
		401,
		{ error: 'unauthorized' }
	);
	await expectJson(
		await hub.send({
			method: 'GET',
			path: '/sync/pull?since=0',
			node: 'other-spoke',
			secret: nucSecret
		}),
		401,
		{ error: 'unauthorized' }
	);
	await expectJson(
		await hub.send({
			method: 'GET',
			path: '/sync/pull?since=0',
			node: 'dcnuc3',
			secret: nucSecret
		}),
		200,
		{ ops: [], last: 0, max: 0, db_id: 'fixture-db', hub: 'fixture-hub' }
	);
}

async function assertNodeScopedPush(hub: HubWorkerFixture, nucSecret: string) {
	const hlc = '001700000000000-000000-dcnuc3';
	const own = { ...operation, node: 'dcnuc3', hlc, op_id: hlc };
	for (const forged of [operation, { ...own, op_id: 'forged-op-id' }]) {
		await expectJson(
			await hub.send({
				method: 'POST',
				path: '/sync/push',
				node: 'dcnuc3',
				secret: nucSecret,
				text: JSON.stringify({ node: 'dcnuc3', ops: [own, forged] })
			}),
			403,
			{ error: 'operation belongs to another node' }
		);
	}
	await expectJson(
		await hub.send({
			method: 'POST',
			path: '/sync/push',
			node: 'dcnuc3',
			secret: nucSecret,
			text: JSON.stringify({ node: 'dcnuc3', ops: [own] })
		}),
		200,
		{ ok: true, applied: 1, db_id: 'fixture-db', last: 1 }
	);
}
