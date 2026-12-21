import { expect, test } from 'vitest';
import { startHubWorker, type HubWorkerFixture } from './support/hubWorkerFixture';

const adminToken = 'synthetic-drain-admin-token-32b';
const ownerSecret = 'synthetic-drain-owner-secret-32b';

function startWorker() {
	return startHubWorker({
		importToken: adminToken,
		nodeSecrets: { TRACKER_NODE_SECRET_PRIMARY: ownerSecret },
		vars: { TRACKER_AGENT_OWNER_NODE: 'primary', TRACKER_AGENT_OWNER_ID: 'owner' }
	});
}

function sendSigned(hub: HubWorkerFixture, path: string, body: Record<string, unknown>) {
	return hub.send({
		method: 'POST',
		path,
		node: 'primary',
		secret: ownerSecret,
		text: JSON.stringify(body)
	});
}

async function reportMachine(hub: HubWorkerFixture, extra: Record<string, unknown>) {
	const sample = {
		project: 'harness',
		at: new Date().toISOString(),
		cores: 8,
		load: [1, 1, 1],
		ram: { available_pct: 60 },
		...extra
	};
	expect((await sendSigned(hub, '/sync/machine', { sample })).status).toBe(200);
}

let seq = 0;
async function queueTask(hub: HubWorkerFixture, id: string, fields: Record<string, unknown> = {}) {
	const hlc = `001700000000000-${String(++seq).padStart(6, '0')}-primary`;
	const op = {
		item_id: id,
		op_id: hlc,
		hlc,
		node: 'primary',
		fields: { auto: id, status: 'open', launch_source: 'automatic', ...fields }
	};
	expect((await sendSigned(hub, '/sync/push', { node: 'primary', ops: [op] })).status).toBe(200);
}

async function readPrimary(hub: HubWorkerFixture) {
	const res = await hub.fetch('/api/computers?project=harness', {
		headers: { authorization: `Bearer ${adminToken}` }
	});
	expect(res.status).toBe(200);
	const data = (await res.json()) as {
		computers: Array<{
			id: string;
			mode: string;
			revision: number;
			activeAgents: number;
			activeTests: number;
		}>;
	};
	return data.computers.find((c) => c.id === 'primary')!;
}

async function setMode(
	hub: HubWorkerFixture,
	mode: 'pause' | 'drain' | 'resume',
	revision: number,
	requestId: string
) {
	const res = await sendSigned(hub, '/api/computers/primary/mode', {
		mode,
		project: 'harness',
		revision,
		requestId
	});
	expect(res.status).toBe(200);
	return res.json();
}

async function permit(hub: HubWorkerFixture, id: string, scope: 'due' | 'automatic' = 'automatic') {
	const res = await sendSigned(hub, `/sync/permit-${scope}`, { id, token: id });
	expect(res.status).toBe(200);
	return res.json();
}

async function placedTargets(hub: HubWorkerFixture, itemId: string) {
	return (await hub.query(
		`SELECT json_extract(fields, '$.launch_target') AS target FROM ops WHERE item_id = '${itemId}' AND json_extract(fields, '$.launch_target') IS NOT NULL`
	)) as Array<{ target: string }>;
}

async function enableWorkerStarts(hub: HubWorkerFixture) {
	const ownerRes = await hub.fetch('/admin/job-owner', {
		method: 'POST',
		headers: { authorization: `Bearer ${adminToken}` },
		body: JSON.stringify({ job: 'starts', owner: 'worker', generation: 0 })
	});
	expect(ownerRes.status).toBe(200);
}

test('MOCK draining blocks placement and direct due/automatic start permits', async () => {
	const hub = await startWorker();
	try {
		await enableWorkerStarts(hub);
		await reportMachine(hub, { activeAgents: 1, activeTests: 1 });
		expect(await setMode(hub, 'drain', 0, 'drain-block')).toMatchObject({
			ok: true,
			mode: 'draining',
			revision: 1
		});
		await queueTask(hub, 'blocked-auto');
		expect(await placedTargets(hub, 'blocked-auto')).toEqual([]);
		expect(await permit(hub, 'blocked-auto', 'automatic')).toEqual({ allowed: false });
		await queueTask(hub, 'blocked-due', {
			launch_source: 'due',
			due: '2020-01-01T00:00:00Z',
			computer: 'primary'
		});
		expect(await permit(hub, 'blocked-due', 'due')).toEqual({ allowed: false });
	} finally {
		await hub.stop();
	}
});

test('MOCK draining ignores legacy, stale, and partial telemetry, auto-pauses when idle, and resumes', async () => {
	const hub = await startWorker();
	try {
		await enableWorkerStarts(hub);
		const t0 = Date.now();
		await reportMachine(hub, { at: new Date(t0).toISOString(), activeAgents: 1, activeTests: 1 });
		expect(await setMode(hub, 'drain', 0, 'drain-1')).toMatchObject({
			ok: true,
			mode: 'draining',
			revision: 1
		});
		await reportMachine(hub, { at: new Date(t0 + 1000).toISOString() });
		expect(await readPrimary(hub)).toMatchObject({ mode: 'draining', revision: 1 });
		await reportMachine(hub, {
			at: new Date(t0 - 5000).toISOString(),
			activeAgents: 0,
			activeTests: 0
		});
		expect(await readPrimary(hub)).toMatchObject({ mode: 'draining', revision: 1 });
		await reportMachine(hub, { at: new Date(t0 + 2000).toISOString(), activeAgents: 0 });
		expect(await readPrimary(hub)).toMatchObject({ mode: 'draining', revision: 1 });
		expect(
			await hub.query(
				"SELECT mode, revision, active_agents, active_tests FROM computer_modes WHERE computer_id = 'primary'"
			)
		).toEqual([{ mode: 'draining', revision: 1, active_agents: 0, active_tests: 1 }]);
		await reportMachine(hub, {
			at: new Date(t0 + 3000).toISOString(),
			activeAgents: 0,
			activeTests: 0
		});
		expect(await readPrimary(hub)).toMatchObject({
			mode: 'paused',
			revision: 2,
			activeAgents: 0,
			activeTests: 0
		});
		await queueTask(hub, 'paused-after-drain', { computer: 'primary' });
		expect(await permit(hub, 'paused-after-drain', 'automatic')).toEqual({ allowed: false });
		expect(await setMode(hub, 'resume', 2, 'resume-1')).toMatchObject({
			ok: true,
			mode: 'active',
			revision: 3
		});
		await queueTask(hub, 'allowed-after-resume');
		expect(await placedTargets(hub, 'allowed-after-resume')).toEqual([{ target: 'primary' }]);
		expect(await permit(hub, 'allowed-after-resume', 'automatic')).toEqual({ allowed: true });
	} finally {
		await hub.stop();
	}
});

test('MOCK pause refuses start permits immediately even with idle capacity', async () => {
	const hub = await startWorker();
	try {
		await hub.fetch('/admin/job-owner', {
			method: 'POST',
			headers: { authorization: `Bearer ${adminToken}` },
			body: JSON.stringify({ job: 'starts', owner: 'worker', generation: 0 })
		});
		await reportMachine(hub, { activeAgents: 0, activeTests: 0 });
		expect(await setMode(hub, 'pause', 0, 'pause-1')).toMatchObject({
			ok: true,
			mode: 'paused',
			revision: 1
		});
		await queueTask(hub, 'paused-item', { computer: 'primary' });
		expect(await permit(hub, 'paused-item', 'automatic')).toEqual({ allowed: false });
		expect(await setMode(hub, 'resume', 1, 'resume-paused')).toMatchObject({
			ok: true,
			mode: 'active',
			revision: 2
		});
		expect(await permit(hub, 'paused-item', 'automatic')).toEqual({ allowed: true });
	} finally {
		await hub.stop();
	}
});
