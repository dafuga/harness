import { expect, test } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startHubWorker, type HubWorkerFixture } from './support/hubWorkerFixture';

const importToken = 'mock-admin';
const options = {
	importToken,
	nodeSecrets: { TRACKER_NODE_SECRET_A: 'mock-a', TRACKER_NODE_SECRET_B: 'mock-b' }
};
function signed(hub: HubWorkerFixture, node: string, path: string, data: unknown) {
	return hub.send({
		method: 'POST',
		path: '/sync/' + path,
		node,
		secret: 'mock-' + node,
		text: JSON.stringify(data)
	});
}
function admin(hub: HubWorkerFixture, path: string, data: unknown) {
	return hub.fetch('/admin/' + path, {
		method: 'POST',
		headers: { authorization: 'Bearer ' + importToken },
		body: JSON.stringify(data)
	});
}
async function queue(hub: HubWorkerFixture, id: string, fields = {}) {
	const hlc = '001700000000000-' + String(++sequence).padStart(6, '0') + '-a';
	const op = {
		item_id: id,
		op_id: hlc,
		hlc,
		node: 'a',
		fields: { auto: id, status: 'open', launch_source: 'automatic', ...fields }
	};
	expect((await signed(hub, 'a', 'push', { node: 'a', ops: [op] })).status).toBe(200);
}
let sequence = 0;
async function sample(hub: HubWorkerFixture, node: string, fields = {}) {
	const sample = {
		at: new Date().toISOString(),
		cores: 8,
		load: [1, 1, 1],
		ram: { available_pct: 60 },
		...fields
	};
	expect((await signed(hub, node, 'machine', { sample })).status).toBe(200);
}
async function permit(hub: HubWorkerFixture, node: string, id: string, scope = 'automatic') {
	return (await signed(hub, node, 'permit-' + scope, { id, token: id })).json();
}
async function race(hub: HubWorkerFixture, id: string, scope: string) {
	const results = await Promise.all(['a', 'b'].map((node) => permit(hub, node, id, scope)));
	expect(results).toEqual(expect.arrayContaining([{ allowed: true }, { allowed: false }]));
	const winner = (results[0] as { allowed: boolean }).allowed ? 'a' : 'b';
	expect(await permit(hub, winner, id, scope)).toEqual({ allowed: false });
	return winner;
}
test('MOCK signed peers compete for one placement, due then automatic admission survives restart', async () => {
	const persistPath = mkdtempSync(join(tmpdir(), 'mock-permits-'));
	let hub = await startHubWorker({ ...options, persistPath });
	try {
		await admin(hub, 'job-owner', { job: 'starts', owner: 'worker', generation: 0 });
		await sample(hub, 'a');
		await sample(hub, 'b');
		await queue(hub, 'due', { launch_source: 'due', due: '2020-01-01T00:00:00Z' });
		const winner = await race(hub, 'due', 'due');
		expect(await permit(hub, winner === 'a' ? 'b' : 'a', 'due')).toEqual({ allowed: false });
		expect(await permit(hub, winner, 'due')).toEqual({ allowed: true });
		await queue(hub, 'auto');
		const placed = await race(hub, 'auto', 'automatic');
		await hub.stop();
		hub = await startHubWorker({ ...options, persistPath });
		expect(await permit(hub, placed, 'auto')).toEqual({ allowed: false });
		expect(await permit(hub, winner, 'due')).toEqual({ allowed: false });
	} finally {
		await hub.stop();
		rmSync(persistPath, { recursive: true, force: true });
	}
});

test('MOCK pins, held and offline nodes, stale intent and revoked credentials fail closed', async () => {
	const hub = await startHubWorker(options);
	try {
		await admin(hub, 'job-owner', { job: 'starts', owner: 'worker', generation: 0 });
		await sample(hub, 'a');
		await sample(hub, 'b', { at: '2020-01-01T00:00:00Z' });
		await queue(hub, 'pin', { computer: 'b' });
		expect(await permit(hub, 'a', 'pin')).toEqual({ allowed: false });
		expect(await permit(hub, 'b', 'pin')).toEqual({ allowed: false });
		await sample(hub, 'b', { held: true });
		expect(await permit(hub, 'b', 'pin')).toEqual({ allowed: false });
		await sample(hub, 'b');
		expect(await permit(hub, 'b', 'pin')).toEqual({ allowed: true });
		await queue(hub, 'old', { auto: 'replacement' });
		expect(await permit(hub, 'a', 'old')).toEqual({ allowed: false });
		await queue(hub, 'revoked', { computer: 'b' });
		await admin(hub, 'revoke', { node: 'b' });
		expect(
			(await signed(hub, 'b', 'permit-automatic', { id: 'revoked', token: 'revoked' })).status
		).toBe(401);
	} finally {
		await hub.stop();
	}
});
