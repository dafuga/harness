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

test('MOCK placement journal excludes a held peer and stale decisions cannot cross handoff', async () => {
	const hub = await startHubWorker(options);
	try {
		const select = (owner: string, generation: number) =>
			admin(hub, 'job-owner', { job: 'starts', owner, generation });
		await select('worker', 0);
		await sample(hub, 'a', { runner: { enabled: true, capacity: { freeSlots: 0 } } });
		await sample(hub, 'b', { runner: { enabled: true, capacity: { freeSlots: 1 } } });
		await queue(hub, 'held', { launch_source: 'due', due: '2020-01-01T00:00:00Z' });
		const data = await hub.send({
			method: 'GET',
			path: '/sync/pull?since=0',
			node: 'b',
			secret: 'mock-b'
		});
		expect(await data.json()).toMatchObject({
			ops: [{ item_id: 'held' }, { item_id: 'held', fields: { launch_target: 'b' } }]
		});
		expect(await permit(hub, 'b', 'held', 'due')).toEqual({ allowed: true });
		await select('off', 1);
		await select('worker', 2);
		expect(await permit(hub, 'b', 'held')).toEqual({ allowed: false });
		await queue(hub, 'future', { launch_source: 'due', due: '2099-01-01T00:00:00Z' });
		expect(await permit(hub, 'b', 'future', 'due')).toEqual({ allowed: false });
		await queue(hub, 'stopped', { schedule_never: 1 });
		expect(await permit(hub, 'b', 'stopped')).toEqual({ allowed: false });
	} finally {
		await hub.stop();
	}
});

test('MOCK a signed Mac result and a Worker grant share one start receipt in either direction', async () => {
	const hub = await startHubWorker({
		...options,
		dbId: 'snapshot',
		nodeSecrets: { ...options.nodeSecrets, TRACKER_JOBS_NODE: 'a' }
	});
	try {
		const select = (owner: string, generation: number) =>
			admin(hub, 'job-owner', { job: 'starts', owner, generation });
		const owner = crypto.randomUUID();
		const lease = async (action: string, generation: number, operation: string) =>
			(
				await signed(hub, 'a', 'job-fence', {
					job: 'starts',
					owner,
					action,
					generation,
					operation,
					db_id: 'snapshot',
					cursor: 2,
					result: 'mock-mac'
				})
			).json();
		await queue(hub, 'mac', { computer: 'b' });
		await queue(hub, 'worker', { computer: 'b' });
		await select('mac', 0);
		expect(await lease('acquire', 1, 'first')).toMatchObject({ allowed: true });
		const macKey = JSON.stringify(['start', 'mac', 'mac']);
		const workerKey = JSON.stringify(['start', 'worker', 'worker']);
		expect(await lease('record', 2, macKey)).toMatchObject({ allowed: true });
		expect(await lease('release', 2, 'stop')).toMatchObject({ allowed: true });
		await select('worker', 2);
		await sample(hub, 'b');
		expect(await permit(hub, 'b', 'mac')).toEqual({ allowed: false });
		expect(await permit(hub, 'b', 'worker')).toEqual({ allowed: true });
		await select('mac', 3);
		expect(await lease('acquire', 4, 'reverse')).toMatchObject({ allowed: true });
		expect(await lease('record', 5, workerKey)).toMatchObject({ allowed: false, result: 'b' });
		expect(await permit(hub, 'b', 'worker')).toEqual({ allowed: false });
	} finally {
		await hub.stop();
	}
});
