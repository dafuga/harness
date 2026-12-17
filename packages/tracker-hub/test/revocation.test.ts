import { expect, test } from 'vitest';
import { startHubWorker, type HubWorkerFixture } from './support/hubWorkerFixture';

const adminToken = 'synthetic-one-time-import-token-32b';
const nucSecret = 'synthetic-dedicated-dcnuc3-secret-32b';
const macSecret = 'synthetic-dedicated-mac-secret-32byt';
const nuc = { method: 'GET', path: '/sync/health', node: 'dcnuc3', secret: nucSecret } as const;
const mac = { ...nuc, node: 'harbor-mbp-2', secret: macSecret } as const;

// The Worker keeps every secret throughout, as a Cloudflare machine does before a change reaches it.
function start(importToken = adminToken) {
	return startHubWorker({
		syncSecret: '',
		importToken,
		nodeSecrets: {
			TRACKER_NODE_SECRET_DCNUC3: nucSecret,
			TRACKER_NODE_SECRET_HARBOR_MBP_2: macSecret
		}
	});
}

function revoke(hub: HubWorkerFixture, body: unknown, token = adminToken) {
	return hub.fetch('/admin/revoke', {
		method: 'POST',
		headers: { authorization: `Bearer ${token}` },
		body: JSON.stringify(body)
	});
}

test('a revoked node key is refused at once and other nodes keep working', async () => {
	const hub = await start();
	try {
		expect((await hub.send(nuc)).status).toBe(200);
		const waiting = hub.send({ ...nuc, path: '/sync/pull?since=0&wait=2' });
		expect((await revoke(hub, { node: 'dcnuc3' })).status).toBe(200);
		expect((await hub.send(nuc)).status).toBe(401);
		const push = { ...nuc, method: 'POST', path: '/sync/push', text: '{"ops":[]}' } as const;
		expect((await hub.send(push)).status).toBe(401);
		expect((await waiting).status).toBe(401);
		expect((await hub.send(mac)).status).toBe(200);
	} finally {
		await hub.stop();
	}
});

test('a revoked admin token is refused at once', async () => {
	const hub = await start();
	const headers = { authorization: `Bearer ${adminToken}` };
	try {
		expect((await hub.fetch('/admin/import/status', { headers })).status).toBe(200);
		expect((await revoke(hub, { token: true })).status).toBe(200);
		expect((await hub.fetch('/admin/import/status', { headers })).status).toBe(401);
		expect((await revoke(hub, { node: 'dcnuc3' })).status).toBe(401);
		expect((await hub.send(nuc)).status).toBe(200);
	} finally {
		await hub.stop();
	}
});

test('revoking needs the admin token and an existing key', async () => {
	const hub = await start();
	try {
		expect((await revoke(hub, { node: 'dcnuc3' }, 'wrong-token')).status).toBe(401);
		for (const body of [{}, { node: 'unknown-node' }, { node: 'dcnuc3', token: true }]) {
			expect((await revoke(hub, body)).status).toBe(404);
		}
		const text = '{"node":"harbor-mbp-2"}';
		const signed = { ...nuc, method: 'POST', path: '/admin/revoke', text } as const;
		expect((await hub.send(signed)).status).toBe(401);
		expect((await hub.send(mac)).status).toBe(200);
	} finally {
		await hub.stop();
	}
});

test('revoking is off without an admin token', async () => {
	const hub = await start('');
	try {
		expect((await revoke(hub, { node: 'dcnuc3' })).status).toBe(404);
		expect((await hub.send(nuc)).status).toBe(200);
	} finally {
		await hub.stop();
	}
});
