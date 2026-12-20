import { expect, test } from 'vitest';
import { startHubWorker, type HubWorkerFixture } from './support/hubWorkerFixture';

const adminToken = 'synthetic-computers-admin-token-32b';
const ownerSecret = 'synthetic-computers-owner-secret-32b';
const otherSecret = 'synthetic-computers-other-secret-32b';
const sharedSecret = 'synthetic-computers-shared-secret-32b';

function startWorker() {
	return startHubWorker({
		syncSecret: sharedSecret,
		importToken: adminToken,
		nodeSecrets: {
			TRACKER_NODE_SECRET_PRIMARY: ownerSecret,
			TRACKER_NODE_SECRET_OTHER: otherSecret
		},
		vars: { TRACKER_AGENT_OWNER_NODE: 'primary', TRACKER_AGENT_OWNER_ID: 'owner' }
	});
}

async function seedPrimary(hub: HubWorkerFixture) {
	const sample = {
		project: 'harness',
		at: Date.now(),
		load: { cpu: 33, memory: 44, disk: 55 },
		activeAgents: 1,
		activeTests: 1,
		testSlotLimit: 4,
		testParts: [{ id: 'tracker-hub:unit', role: 'runner', status: 'running' }]
	};
	const res = await hub.send({
		method: 'POST',
		path: '/sync/machine',
		node: 'primary',
		secret: ownerSecret,
		text: JSON.stringify({ sample })
	});
	expect(res.status).toBe(200);
}

const adminFetch = (hub: HubWorkerFixture, path: string, init: RequestInit = {}) =>
	hub.fetch(path, {
		...init,
		headers: { authorization: `Bearer ${adminToken}`, ...init.headers }
	});

const ownerPost = (hub: HubWorkerFixture, body: Record<string, unknown>) =>
	hub.send({
		method: 'POST',
		path: '/api/computers/primary/mode',
		node: 'primary',
		secret: ownerSecret,
		text: JSON.stringify(body)
	});

test('MOCK worker dispatch denies unauthenticated, shared, and non-owner nodes', async () => {
	const hub = await startWorker();
	try {
		await seedPrimary(hub);
		const modeBody = { mode: 'drain', project: 'harness', revision: 0, requestId: 'o-1' };
		expect((await hub.fetch('/api/computers')).status).toBe(401);
		expect(
			(await hub.fetch('/api/computers/primary/mode', { method: 'POST', body: '{}' })).status
		).toBe(401);
		expect(
			(
				await hub.send({
					method: 'GET',
					path: '/api/computers',
					node: 'unscoped',
					secret: sharedSecret
				})
			).status
		).toBe(401);
		expect(
			(
				await hub.send({
					method: 'GET',
					path: '/api/computers',
					node: 'other',
					secret: otherSecret
				})
			).status
		).toBe(403);
		expect(
			(
				await hub.send({
					method: 'POST',
					path: '/api/computers/primary/mode',
					node: 'other',
					secret: otherSecret,
					text: JSON.stringify(modeBody)
				})
			).status
		).toBe(403);
	} finally {
		await hub.stop();
	}
});

test('MOCK worker dispatch persists mode changes, replays idempotently, and reads back', async () => {
	const hub = await startWorker();
	try {
		await seedPrimary(hub);
		const listRes = await hub.send({
			method: 'GET',
			path: '/api/computers?project=harness',
			node: 'primary',
			secret: ownerSecret
		});
		expect(listRes.status).toBe(200);
		expect(listRes.headers.get('cache-control')).toBe('no-store');
		expect(await listRes.json()).toMatchObject({
			ok: true,
			computers: [{ id: 'primary', mode: 'active', revision: 0, activeAgents: 1, activeTests: 1 }]
		});
		const drain = { mode: 'drain', project: 'harness', revision: 0, requestId: 'w-drain-1' };
		expect(await (await ownerPost(hub, drain)).json()).toMatchObject({
			ok: true,
			mode: 'draining',
			revision: 1,
			idempotentReplay: false
		});
		expect(await (await ownerPost(hub, drain)).json()).toMatchObject({
			ok: true,
			mode: 'draining',
			revision: 1,
			idempotentReplay: true
		});
		expect((await ownerPost(hub, { ...drain, mode: 'resume' })).status).toBe(409);
		const stale = await ownerPost(hub, { ...drain, mode: 'resume', requestId: 'w-stale' });
		expect(stale.status).toBe(409);
		expect(await stale.json()).toMatchObject({ code: 'REVISION_CONFLICT', revision: 1 });
		expect(await (await adminFetch(hub, '/api/computers')).json()).toMatchObject({
			ok: true,
			computers: [{ id: 'primary', mode: 'draining', status: 'draining', revision: 1 }]
		});
	} finally {
		await hub.stop();
	}
});

test('MOCK worker dispatch refuses revoked owner node keys and revoked admin tokens', async () => {
	const hub = await startWorker();
	try {
		await seedPrimary(hub);
		expect((await adminFetch(hub, '/api/computers')).status).toBe(200);
		expect(
			(await adminFetch(hub, '/admin/revoke', { method: 'POST', body: '{"node":"primary"}' }))
				.status
		).toBe(200);
		expect(
			(
				await hub.send({
					method: 'GET',
					path: '/api/computers',
					node: 'primary',
					secret: ownerSecret
				})
			).status
		).toBe(401);
		expect((await adminFetch(hub, '/api/computers/primary/mode', { method: 'PUT' })).status).toBe(
			405
		);
		expect(
			(await adminFetch(hub, '/admin/revoke', { method: 'POST', body: '{"token":true}' })).status
		).toBe(200);
		expect((await adminFetch(hub, '/api/computers')).status).toBe(401);
	} finally {
		await hub.stop();
	}
});
