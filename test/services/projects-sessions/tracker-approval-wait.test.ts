import { DatabaseSync } from 'node:sqlite';
import { onTestFinished, test } from 'vitest';
import { expect } from '../../verificationExpect';
import { sweepApprovalWaits } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerApprovalWaits';
import { sweepDependencyWaits } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerDependencyWaits';
import { readWatchdogAlerts } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';
import { trackerStallFields } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerStallEvents';
import { releaseTrackerDependencies } from '../../../src/services/projects-sessions/tracker-supervisor-service/releaseTrackerDependencies';
import { stallRetroRuntime } from '../../support/trackerStallRetrosFixture';

const DESIGN = 'dsgn0001';
const BUILD = 'bld00001';
const minute = 60_000;
const replayReason =
	'waiting on Chief of Staff to confirm approved Tasks recovery path under va489z stop order';

function world() {
	const database = new DatabaseSync(':memory:');
	onTestFinished(() => database.close());
	let now = Date.UTC(2026, 11, 20, 12, 0, 0);
	const { store, items } = stallRetroRuntime(database, () => now);
	for (const id of [DESIGN, BUILD])
		store.appendLocal({
			itemId: id,
			fields: { title: id, kind: 'task', project: 'harness', computer: 'daniel-primary-mbp' }
		});
	const post = (id: string, verb: string, body: object, actor: string | null) =>
		items.handle(
			new Request(`http://tracker.fixture/items/${id}/${verb}`, {
				method: 'POST',
				headers: actor ? { 'x-tracker-as': actor } : {},
				body: JSON.stringify(body)
			})
		);
	const act = async (
		id: string,
		verb: string,
		body: object = {},
		actor: string | null = 'Chief of Staff'
	) => {
		now += minute;
		const response = await post(id, verb, body, actor);
		expect(response.status, `${verb} ${id}`).toBe(200);
		return response.json();
	};
	const read = async (path: string) =>
		(await items.handle(new Request(`http://tracker.fixture/items${path}`))).json();
	return {
		store,
		act,
		post,
		hold: (body: object = {}) =>
			act(BUILD, 'block', { reason: replayReason, on: DESIGN, approval: true, ...body }),
		/** One supervisor pass, in the order the hub runs it. */
		pass: () => {
			releaseTrackerDependencies(store);
			sweepDependencyWaits(store);
			sweepApprovalWaits(store);
		},
		build: () => read(`/${BUILD}`),
		retros: () => read(`?status=all&parent=${BUILD}`),
		alerts: () =>
			Object.values(readWatchdogAlerts(store)).filter(({ item_id }) => item_id === BUILD),
		now: () => now,
		advance: (ms: number) => (now += ms)
	};
}

test('finishing the design neither releases, launches, alerts nor retros an approval hold', async () => {
	const w = world();
	await w.hold({ owner: 'Chief of Staff' });
	await w.act(DESIGN, 'done', { note: 'sheets delivered, awaiting review' });
	w.store.appendLocal({
		itemId: BUILD,
		fields: trackerStallFields('blocked', replayReason, '4731')
	});
	w.pass();
	w.advance(2 * minute);
	w.pass();
	expect(await w.build()).toMatchObject({
		status: 'blocked',
		blocked_on: DESIGN,
		blocked_approval: expect.any(String),
		auto: null
	});
	expect(await w.retros()).toEqual([]);
	expect(w.alerts()).toEqual([]);
});

test('a recorded approval prompts the owner once and launches nothing', async () => {
	const w = world();
	await w.hold({ owner: 'Priorities manager' });
	await w.act(DESIGN, 'done', { note: 'sheets delivered' });
	await w.act(DESIGN, 'answer', { answer: 'Use the board design.' }, 'Daniel');
	w.pass();
	w.pass();
	expect(w.alerts()).toMatchObject([
		{ kind: 'approval-released', reason: expect.stringContaining('Owner: Priorities manager') }
	]);
	expect(w.alerts()[0].reason).not.toContain('board design');
	// Acknowledging the prompt clears it from the channel; it must not come back.
	w.store.writeMeta({ watchdog_alerts: '{}' });
	w.pass();
	expect(w.alerts()).toEqual([]);
	expect(await w.build()).toMatchObject({ status: 'blocked', auto: null });
	expect(await w.retros()).toEqual([]);
	await w.act(BUILD, 'unblock');
	const released = await w.build();
	expect(released.blocked_approval).toBeUndefined();
	expect(released.status).toBe('in_progress');
});

test('an approval given from the Hub counts and a later decision prompts again', async () => {
	const w = world();
	await w.hold();
	await w.act(DESIGN, 'answer', { answer: 'Redo the header.', by: 'Daniel via Hub' }, null);
	w.pass();
	const [first] = w.alerts();
	await w.act(DESIGN, 'answer', { answer: 'Approved.' }, 'Daniel');
	w.pass();
	const [second] = w.alerts();
	expect(first.identity).not.toBe(second.identity);
});

test.each([
	['an answer older than the hold', 'Daniel', true],
	['a Hub answer with no named person', null, false],
	['an answer the design session gave itself', 'tracker-run-1@daniel-primary-mbp', false],
	['an answer from an unattended script', 'tracker-local', false]
])('%s is not an approval', async (_, actor, before) => {
	const w = world();
	const answer = () => w.act(DESIGN, 'answer', { answer: 'Looks fine.' }, actor);
	if (before) await answer();
	await w.hold();
	if (!before) await answer();
	w.pass();
	expect(w.alerts()).toEqual([]);
});

test('the prompt names a live run and a remaining pause', async () => {
	const w = world();
	await w.hold();
	w.store.appendLocal({ itemId: BUILD, fields: { schedule_off: 1 } });
	w.store.database
		.prepare(
			`INSERT INTO runs (id, item_id, auto_token, rung, cli, model, state, queued_at, started_at)
			VALUES (501, ?, 'token-501', 'opus', 'claude', 'claude-opus-5-5', 'running', ?, ?)`
		)
		.run(BUILD, w.now(), w.now());
	await w.act(DESIGN, 'answer', { answer: 'Approved.' });
	w.pass();
	expect(w.alerts()).toHaveLength(1);
	expect(w.alerts()[0].reason).toContain('#501');
	expect(w.alerts()[0].reason).toContain('do not launch another');
	expect(w.alerts()[0].reason).toMatch(/still held/);
	expect(await w.build()).toMatchObject({ status: 'blocked', auto: null });
});

test('an approval hold past its recheck time alerts the owner once', async () => {
	const w = world();
	await w.hold({ recheck: new Date(w.now() + 30 * minute).toISOString() });
	await w.act(DESIGN, 'done');
	w.pass();
	expect(w.alerts()).toEqual([]);
	w.advance(60 * minute);
	w.pass();
	w.pass();
	expect(w.alerts()).toMatchObject([
		{ kind: 'dependency-wait', reason: expect.stringContaining('no approval') }
	]);
	expect(await w.retros()).toEqual([]);
});

test('an approval hold needs a decision item, and a plain block clears it', async () => {
	const w = world();
	const refused = await w.post(BUILD, 'block', { reason: 'x', approval: true }, 'Chief of Staff');
	expect(refused.status).toBe(400);
	await w.act(BUILD, 'block', { on: DESIGN, approval: true });
	expect(await w.build()).toMatchObject({ blocked_reason: `waiting for approval of ${DESIGN}` });
	await w.act(BUILD, 'block', { reason: 'The deployed gate failed twice.' });
	expect((await w.build()).blocked_approval).toBeUndefined();
	expect(await w.retros()).toMatchObject([{ title: expect.stringContaining('Retro:') }]);
});

test('an unlinked wait on Chief of Staff to confirm is a named wait, not a stall', async () => {
	const w = world();
	await w.act(BUILD, 'block', { reason: replayReason });
	expect(await w.retros()).toEqual([]);
});
