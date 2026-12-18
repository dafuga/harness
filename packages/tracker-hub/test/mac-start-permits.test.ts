import { expect, test } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startHubWorker, type HubWorkerFixture } from './support/hubWorkerFixture';

const importToken = 'mock-admin';
const macNode = 'daniel-primary-mbp';
const options = {
	importToken,
	dbId: 'mock-mac-starts',
	nodeSecrets: {
		TRACKER_JOBS_NODE: macNode,
		TRACKER_NODE_SECRET_DANIEL_PRIMARY_MBP: 'mock-mac',
		TRACKER_NODE_SECRET_DCNUC3: 'mock-dcnuc3',
		TRACKER_NODE_SECRET_HARBOR_MBP_2: 'mock-harbor'
	}
};

const secrets: Record<string, string> = {
	[macNode]: 'mock-mac',
	dcnuc3: 'mock-dcnuc3',
	'harbor-mbp-2': 'mock-harbor'
};

function signed(hub: HubWorkerFixture, node: string, path: string, data: unknown) {
	return hub.send({
		method: 'POST',
		path: '/sync/' + path,
		node,
		secret: secrets[node],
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

async function acquireMacStarts(hub: HubWorkerFixture, owner: string, generation: number) {
	const body = {
		job: 'starts',
		action: 'acquire',
		owner,
		generation,
		operation: crypto.randomUUID(),
		db_id: options.dbId,
		cursor: 0
	};
	const reply = (await (await signed(hub, macNode, 'job-fence', body)).json()) as {
		allowed: boolean;
		generation: number;
	};
	expect(reply.allowed).toBe(true);
	return reply.generation;
}

function permit(hub: HubWorkerFixture, node: string, id: string, scope: 'due' | 'automatic') {
	return signed(hub, node, 'permit-' + scope, { id, token: id });
}

async function permitJson(
	hub: HubWorkerFixture,
	node: string,
	id: string,
	scope: 'due' | 'automatic' = 'automatic'
) {
	return (await permit(hub, node, id, scope)).json();
}

async function answerAll(
	hub: HubWorkerFixture,
	{ owner, generation }: { owner: string; generation: number },
	decide: (req: { scope: string; id: string; token: string; peer: string }) => boolean
) {
	const poll = (await (
		await signed(hub, macNode, 'starts/poll', { owner, generation, waitMs: 1000 })
	).json()) as {
		active: boolean;
		requests: { operation: string; scope: string; id: string; token: string; peer: string }[];
	};
	expect(poll.active).toBe(true);
	const replies = [];
	for (const req of poll.requests) {
		const res = await signed(hub, macNode, 'starts/result', {
			owner,
			generation,
			operation: req.operation,
			allowed: decide(req)
		});
		replies.push({ req, reply: await res.json() });
	}
	return replies;
}

test('MOCK fails closed without an active leased Mac and rejects non-Mac pollers', async () => {
	const hub = await startHubWorker(options);
	try {
		expect(await permitJson(hub, 'dcnuc3', 'off-item', 'due')).toEqual({ allowed: false });
		await admin(hub, 'job-owner', { job: 'starts', owner: 'mac', generation: 0 });
		expect(await permitJson(hub, 'dcnuc3', 'unleased-item', 'due')).toEqual({ allowed: false });
		const owner = crypto.randomUUID();
		const generation = await acquireMacStarts(hub, owner, 1);
		const badPoll = await signed(hub, 'dcnuc3', 'starts/poll', { owner, generation, waitMs: 50 });
		expect(await badPoll.json()).toEqual({ active: false, requests: [] });
		const badRes = await signed(hub, 'dcnuc3', 'starts/result', {
			owner,
			generation,
			operation: 'fake',
			allowed: true
		});
		expect(await badRes.json()).toMatchObject({ accepted: false, allowed: false, reason: 'stale' });
	} finally {
		await hub.stop();
	}
});

test('MOCK races two eligible spokes via leased Mac and prevents replay across restart', async () => {
	const persistPath = mkdtempSync(join(tmpdir(), 'mock-mac-starts-'));
	let hub = await startHubWorker({ ...options, persistPath });
	try {
		await admin(hub, 'job-owner', { job: 'starts', owner: 'mac', generation: 0 });
		const owner = crypto.randomUUID();
		const generation = await acquireMacStarts(hub, owner, 1);

		const dueRace = Promise.all([
			permitJson(hub, 'dcnuc3', 'due-1', 'due'),
			permitJson(hub, 'harbor-mbp-2', 'due-1', 'due')
		]);
		let answered = 0;
		while (answered < 2)
			answered += (await answerAll(hub, { owner, generation }, () => true)).length;
		const dueResults = (await dueRace) as { allowed: boolean }[];
		expect(dueResults).toEqual(expect.arrayContaining([{ allowed: true }, { allowed: false }]));
		const winner = dueResults[0].allowed ? 'dcnuc3' : 'harbor-mbp-2';
		const loser = winner === 'dcnuc3' ? 'harbor-mbp-2' : 'dcnuc3';

		expect(await permitJson(hub, loser, 'due-1', 'automatic')).toEqual({ allowed: false });

		const winnerAuto = permitJson(hub, winner, 'due-1', 'automatic');
		await answerAll(hub, { owner, generation }, () => true);
		expect(await winnerAuto).toEqual({ allowed: true });
		expect(await permitJson(hub, winner, 'due-1', 'automatic')).toEqual({ allowed: false });

		await signed(hub, macNode, 'job-fence', {
			job: 'starts',
			action: 'release',
			owner,
			generation,
			operation: crypto.randomUUID()
		});
		await hub.stop();
		hub = await startHubWorker({ ...options, persistPath });
		await acquireMacStarts(hub, crypto.randomUUID(), generation);
		expect(await permitJson(hub, winner, 'due-1', 'due')).toEqual({ allowed: false });
		expect(await permitJson(hub, winner, 'due-1', 'automatic')).toEqual({ allowed: false });
	} finally {
		await hub.stop();
		rmSync(persistPath, { recursive: true, force: true });
	}
});

test('MOCK rejects ineligible, stale, replayed and revoked requests and fails closed on release', async () => {
	const hub = await startHubWorker(options);
	try {
		await admin(hub, 'job-owner', { job: 'starts', owner: 'mac', generation: 0 });
		const owner = crypto.randomUUID();
		const generation = await acquireMacStarts(hub, owner, 1);

		const denied = permitJson(hub, 'dcnuc3', 'retry-1', 'automatic');
		const [first] = await answerAll(hub, { owner, generation }, () => false);
		expect(await denied).toEqual({ allowed: false });
		expect(first.reply).toEqual({ accepted: true, allowed: false });

		const replay = await signed(hub, macNode, 'starts/result', {
			owner,
			generation,
			operation: first.req.operation,
			allowed: true
		});
		expect(await replay.json()).toEqual({ accepted: false, allowed: false, reason: 'replay' });

		const stale = await signed(hub, macNode, 'starts/result', {
			owner,
			generation: generation - 1,
			operation: first.req.operation,
			allowed: true
		});
		expect(await stale.json()).toEqual({ accepted: false, allowed: false, reason: 'stale' });

		const retried = permitJson(hub, 'dcnuc3', 'retry-1', 'automatic');
		await answerAll(hub, { owner, generation }, () => true);
		expect(await retried).toEqual({ allowed: true });

		const waiting = permitJson(hub, 'dcnuc3', 'release-1', 'due');
		await signed(hub, macNode, 'job-fence', {
			job: 'starts',
			action: 'release',
			owner,
			generation,
			operation: crypto.randomUUID()
		});
		expect(await waiting).toEqual({ allowed: false });

		await admin(hub, 'revoke', { node: 'harbor-mbp-2' });
		expect((await permit(hub, 'harbor-mbp-2', 'revoked-1', 'due')).status).toBe(401);
	} finally {
		await hub.stop();
	}
});
