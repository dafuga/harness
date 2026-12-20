import { expect, test } from 'vitest';
import { chiefHubOptions, chiefTestClient, fakeHttpsSink } from './support/fakeHttpsSink';
import { startHubWorker } from './support/hubWorkerFixture';

const DESIGN = 'dsgn000001';
const BUILD = 'bld0000001';
const BASE_MS = Date.UTC(2026, 11, 20, 12, 0, 0);

function op(seq: number, itemId: string, fields: Record<string, unknown>, actor?: string | null) {
	const hlc = `${String(BASE_MS + seq * 60_000).padStart(15, '0')}-000000-dcnuc3`;
	return {
		op_id: hlc,
		item_id: itemId,
		fields,
		hlc,
		node: 'dcnuc3',
		...(actor ? { actor } : {})
	};
}

const isoAt = (seq: number) => new Date(BASE_MS + seq * 60_000).toISOString();
const answerOp = (seq: number, answer: string, by: string, actor?: string | null) =>
	op(seq, DESIGN, { answer, answered_at: isoAt(seq), answered_by: by }, actor);

async function setupWorkerHub() {
	const sink = await fakeHttpsSink({ mock: true });
	const hub = await startHubWorker(chiefHubOptions(sink.url, { digestIntervalMs: 60_000 }));
	const client = chiefTestClient(hub);
	const push = (ops: unknown[]) => client.spoke('POST', '/sync/push', { node: 'dcnuc3', ops });
	const pull = () =>
		client.spoke<{ ops: Array<{ item_id: string; fields: Record<string, unknown> }> }>(
			'GET',
			'/sync/pull?since=0&limit=100'
		);
	const pickup = () =>
		client.spoke<{ items: Array<{ id: string; kind: string; payload: Record<string, unknown> }> }>(
			'GET',
			'/sync/chief/pickup'
		);
	const tick = () => client.spoke('POST', '/sync/chief/tick', {});
	const ownChief = () => client.owner('chief', 'worker', 0);
	const seedHold = (extra: Record<string, unknown> = {}) =>
		push([
			op(1, DESIGN, { title: 'Design review', kind: 'task', status: 'open' }),
			op(2, BUILD, {
				title: 'Build after approval',
				kind: 'task',
				status: 'blocked',
				blocked_on: DESIGN,
				blocked_owner: 'Priorities manager',
				blocked_approval: isoAt(2),
				blocked_reason: `waiting for approval of ${DESIGN}`,
				...extra
			})
		]);
	return {
		sink,
		client,
		push,
		pull,
		pickup,
		tick,
		ownChief,
		seedHold,
		stop: async () => {
			await hub.stop();
			await sink.stop();
		}
	};
}

test('finishing upstream neither prompts, launches, nor unblocks an approval wait', async () => {
	const w = await setupWorkerHub();
	try {
		await w.seedHold();
		await w.push([op(3, DESIGN, { status: 'done' }, 'Chief of Staff')]);
		expect(await w.ownChief()).toMatchObject({ allowed: true, generation: 1 });
		await w.tick();
		expect((await w.pickup()).items).toEqual([]);
		expect(w.sink.effects).toEqual([]);
		const notes = (await w.pull()).ops.filter(
			(e) => e.item_id === BUILD && typeof e.fields['note+'] === 'string'
		);
		expect(notes).toEqual([]);
	} finally {
		await w.stop();
	}
});

test('recorded CoS decision prompts owner once, stays blocked, and hides answer text', async () => {
	const w = await setupWorkerHub();
	try {
		await w.seedHold();
		await w.push([
			op(3, DESIGN, { status: 'done' }, 'Chief of Staff'),
			answerOp(4, 'Secret board design approval text.', 'Chief of Staff', 'Chief of Staff')
		]);
		expect(await w.ownChief()).toMatchObject({ allowed: true, generation: 1 });
		await w.sink.waitForEffects(1, 3000);
		await w.tick();
		const items = (await w.pickup()).items;
		expect(items).toHaveLength(1);
		expect(items[0]).toMatchObject({
			kind: 'approval_released',
			payload: {
				event: 'approval_released',
				item_id: BUILD,
				upstream_id: DESIGN,
				owner: 'Priorities manager',
				decider: 'Chief of Staff',
				status: 'blocked'
			}
		});
		const text = String(items[0].payload.text);
		expect(text).toContain('Chief of Staff recorded a decision on dsgn00');
		expect(text).toContain('Owner: Priorities manager');
		expect(text).toContain('Nothing was launched.');
		expect(text).not.toContain('Secret board design approval text.');
		expect(await w.client.spoke('POST', '/sync/chief/ack', { ids: [items[0].id] })).toEqual({
			ok: true,
			acked: 1
		});
		await w.tick();
		expect((await w.pickup()).items).toEqual([]);
		const buildOps = (await w.pull()).ops.filter((e) => e.item_id === BUILD);
		const notes = buildOps.filter((e) =>
			String(e.fields['note+'] ?? '').startsWith('watchdog approval-released:')
		);
		expect(notes).toHaveLength(1);
		expect(buildOps.every((e) => e.fields.auto === undefined)).toBe(true);
		expect(buildOps.every((e) => e.fields.status !== 'in_progress')).toBe(true);
	} finally {
		await w.stop();
	}
});

test('Hub decision counts and a later decision prompts again with a new identity', async () => {
	const w = await setupWorkerHub();
	try {
		await w.seedHold();
		await w.push([answerOp(3, 'Redo header.', 'Daniel via Hub', null)]);
		expect(await w.ownChief()).toMatchObject({ allowed: true, generation: 1 });
		await w.sink.waitForEffects(1, 3000);
		await w.push([answerOp(5, 'Approved now.', 'Daniel', 'Daniel')]);
		await w.tick();
		await w.sink.waitForEffects(2, 3000);
		const items = (await w.pickup()).items;
		expect(items).toHaveLength(2);
		expect(items[0].payload.decider).toBe('Daniel');
		expect(items[1].payload.decider).toBe('Daniel');
		expect(items[0].payload.identity).not.toBe(items[1].payload.identity);
	} finally {
		await w.stop();
	}
});

test.each([
	['answer older than the hold', 1, 'Daniel', 'Daniel'],
	['Hub answer without named person', 3, 'someone', null],
	['design session answer', 3, 'tracker-run-1', 'tracker-run-1@daniel-primary-mbp'],
	['unattended script answer', 3, 'tracker-local', 'tracker-local']
])('ignores %s', async (_, seq, answeredBy, actor) => {
	const w = await setupWorkerHub();
	try {
		await w.seedHold();
		await w.push([answerOp(seq, 'Looks fine.', answeredBy, actor)]);
		expect(await w.ownChief()).toMatchObject({ allowed: true, generation: 1 });
		await w.tick();
		expect((await w.pickup()).items).toEqual([]);
		expect(w.sink.effects).toEqual([]);
	} finally {
		await w.stop();
	}
});

test('names live run, schedule hold, and unanswered question in the prompt', async () => {
	const w = await setupWorkerHub();
	try {
		await w.seedHold({ schedule_never: 1, needs_daniel: 1, resolved: 0 });
		await w.client.spoke('POST', '/sync/machine', {
			node: 'dcnuc3',
			sample: {
				node: 'dcnuc3',
				role: 'other',
				cores: 8,
				load: [1, 1, 1],
				ram: { total_mb: 16384, available_mb: 8192 },
				disks: []
			},
			runs: [
				{ id: 501, item_id: BUILD, state: 'running', queued_at: Date.now(), started_at: Date.now() }
			]
		});
		await w.push([answerOp(3, 'Approved.', 'Chief of Staff', 'Chief of Staff')]);
		expect(await w.ownChief()).toMatchObject({ allowed: true, generation: 1 });
		await w.sink.waitForEffects(1, 3000);
		const text = String((await w.pickup()).items[0].payload.text);
		expect(text).toContain('Run #501 is still live; do not launch another.');
		expect(text).toContain('It is still held: Never auto-launch.');
		expect(text).toContain('It also has a question waiting for an answer.');
	} finally {
		await w.stop();
	}
});

test('does not emit approval prompt when chief job is owned by mac', async () => {
	const w = await setupWorkerHub();
	try {
		await w.seedHold();
		await w.push([answerOp(3, 'Approved.', 'Chief of Staff', 'Chief of Staff')]);
		expect(await w.client.owner('chief', 'mac', 0)).toMatchObject({ allowed: true, generation: 1 });
		expect(await w.tick()).toMatchObject({ ran: false });
		expect((await w.pickup()).items).toEqual([]);
		expect(w.sink.effects).toEqual([]);
	} finally {
		await w.stop();
	}
});
