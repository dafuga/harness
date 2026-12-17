import { expect, test } from 'vitest';
import { startHubWorker } from './support/hubWorkerFixture';

const removed = 'synthetic-removed-node-secret-32bytes';
const rotated = 'synthetic-rotated-node-secret-32bytes';
const importToken = 'synthetic-one-time-import-token-32b';
const healthPath = '/sync/health';

test('removed secrets stop working while the object is still running', async () => {
	const hub = await startHubWorker({
		syncSecret: '',
		staleObjectSecrets: {
			TRACKER_NODE_SECRET_DCNUC3: removed,
			TRACKER_HUB_IMPORT_TOKEN: importToken
		}
	});
	try {
		const signed = { method: 'GET', path: healthPath, node: 'dcnuc3', secret: removed } as const;
		expect((await hub.send(signed)).status).toBe(401);
		const admin = await hub.fetch('/admin/import/status', {
			headers: { authorization: `Bearer ${importToken}` }
		});
		expect(admin.status).toBe(404);
	} finally {
		await hub.stop();
	}
});

test('added and rotated secrets work while the object is still running', async () => {
	const hub = await startHubWorker({
		dbId: 'fixture-db',
		syncSecret: '',
		importToken,
		nodeSecrets: { TRACKER_NODE_SECRET_DCNUC3: rotated },
		staleObjectSecrets: { TRACKER_NODE_SECRET_DCNUC3: removed }
	});
	try {
		const signed = { method: 'GET', path: healthPath, node: 'dcnuc3' } as const;
		expect((await hub.send({ ...signed, secret: removed })).status).toBe(401);
		expect((await hub.send({ ...signed, secret: rotated })).status).toBe(200);
		const admin = await hub.fetch('/admin/import/status', {
			headers: { authorization: `Bearer ${importToken}` }
		});
		expect(admin.status).toBe(200);
	} finally {
		await hub.stop();
	}
});

test('a caller cannot claim to be verified', async () => {
	const hub = await startHubWorker({ syncSecret: '' });
	try {
		for (const verified of ['node', 'shared', 'admin']) {
			const headers = { 'x-tracker-node': 'dcnuc3', 'x-tracker-hub-verified': verified };
			expect((await hub.fetch(healthPath, { headers })).status).toBe(401);
			expect((await hub.fetch('/admin/import/status', { headers })).status).toBe(404);
		}
	} finally {
		await hub.stop();
	}
});
