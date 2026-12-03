import { test } from 'vitest';
import { expect } from '../../verificationExpect';
import { measureWorkload } from '../../support/measureWorkload';
import { hub, phoneWrite, updatedAt } from './trackerPhoneFixture';

const pullJson = async (fixture: ReturnType<typeof hub>, query?: string) =>
	(await fixture.pull(query)).json();
const writeJson = async (fixture: ReturnType<typeof hub>, body: object) =>
	(await fixture.write(body)).json();

function checkSnapshot(first: unknown) {
	expect(first).toMatchObject({
		kind: 'snapshot',
		snapshotId: expect.any(String),
		cursor: expect.any(String),
		continuation: null,
		hubTime: updatedAt,
		partial: true,
		rows: [
			{
				id: 'fixture001',
				title: 'Review task',
				project: 'harness',
				status: 'open',
				stage: 'idea',
				updatedAt,
				dueAt: null,
				notes: [{ id: expect.any(String), author: 'fixture', at: updatedAt, text: '[redacted]' }],
				flag: null,
				runs: [
					{
						id: '7',
						origin: 'fixture',
						state: 'running',
						outcome: null,
						queuedAt: 1,
						startedAt: 2,
						endedAt: null
					}
				]
			}
		]
	});
}

test('bootstraps a redacted snapshot and sends a replayable delta for a run without an item edit', async () => {
	const fixture = hub();
	try {
		fixture.item('fixture001', {
			title: 'Review task',
			status: 'open',
			agent: 'harness',
			needs_daniel: true,
			question: 'Review this',
			'note+': 'api_key=synthetic-example-secret'
		});
		fixture.item('fixture002', { title: 'Private item', status: 'open', sensitive: true });
		fixture.db.exec(`
			CREATE TABLE runs(id INTEGER, item_id TEXT, state TEXT, outcome TEXT,
				queued_at INTEGER, started_at INTEGER, ended_at INTEGER, session_id TEXT);
			INSERT INTO runs VALUES (7, 'fixture001', 'running', NULL, 1, 2, NULL, 'host-only');
		`);
		const response = await fixture.pull();
		expect(response.status).toBe(200);
		const first = await response.json();
		checkSnapshot(first);
		const firstJson = JSON.stringify(first);
		expect(firstJson).not.toMatch(/Private item|synthetic-example|host-only|Review this/);
		const release = await checkReleaseDelta(fixture, first.cursor);
		fixture.db.exec("UPDATE runs SET state = 'finished', outcome = 'done', ended_at = 3");
		const request = '&cursor=' + release.cursor;
		const delta = await pullJson(fixture, request);
		expect(delta).toMatchObject({
			kind: 'delta',
			requestCursor: release.cursor,
			cursor: expect.any(String),
			hasMore: false,
			operations: [
				{ id: 'fixture001', row: { runs: [{ state: 'finished', outcome: 'done', endedAt: 3 }] } }
			]
		});
		fixture.restart();
		expect(await pullJson(fixture, request)).toEqual(delta);
		const planningCursor = await checkPlanningDelta(fixture, delta.cursor);
		fixture.item('fixture001', { deleted: true });
		const removed = await pullJson(fixture, '&cursor=' + planningCursor);
		expect(removed.operations).toEqual([{ id: 'fixture001', row: null }]);
		const caughtUp = await pullJson(fixture, '&cursor=' + removed.cursor);
		expect(caughtUp).toMatchObject({ operations: [], cursor: removed.cursor, hasMore: false });
	} finally {
		fixture.db.close();
	}
});

/** The question and its choices reach the phone only once Chief of Staff releases them. */
async function checkReleaseDelta(fixture: ReturnType<typeof hub>, cursor: string) {
	const ask = {
		question: 'Review this',
		options: [{ label: 'Use existing', recommended: true }, { label: 'Start fresh' }],
		ask_command: "  printf '%s\\n' 'first fixture'\n  git status --short  ",
		ask_host: 'primary-mac'
	};
	expect((await fixture.release('fixture001', ask)).status).toBe(200);
	const release = await pullJson(fixture, '&cursor=' + cursor);
	expect(release.operations).toMatchObject([
		{ id: 'fixture001', row: { flag: { state: 'open', at: updatedAt, ...ask } } }
	]);
	return release as { cursor: string };
}

async function checkPlanningDelta(fixture: ReturnType<typeof hub>, cursor: string) {
	fixture.item('fixture001', {
		planning_artifact_detail: '{"summary":"Designs are ready"}',
		planning_promotion_detail: JSON.stringify({ by: 'Fixture Planner', at: updatedAt })
	});
	const changed = await pullJson(fixture, '&cursor=' + cursor);
	expect(changed.operations).toMatchObject([
		{
			id: 'fixture001',
			row: {
				stage: 'detail',
				planning: {
					artifacts: { detail: { summary: 'Designs are ready' } },
					promotions: [{ stage: 'detail', by: 'Fixture Planner', at: updatedAt }]
				}
			}
		}
	]);
	return changed.cursor as string;
}

test('rejects another scope cursor, malformed scope and replica reads from a spoke', async () => {
	const central = hub();
	const spoke = hub('spoke');
	try {
		const snapshot = await pullJson(central);
		expect(snapshot).toMatchObject({ kind: 'snapshot', rows: [], cursor: expect.any(String) });
		const url = 'http://localhost/phone-replica/v1?scope=';
		const otherUrl = url + 'b'.repeat(64) + '&cursor=' + snapshot.cursor;
		const other = await central.restart().items.handle(new Request(otherUrl));
		expect(await other.json()).toEqual({ kind: 'reset', reason: 'cursor' });
		const invalid = await central.restart().items.handle(new Request(url + 'invalid'));
		expect(invalid.status).toBe(400);
		expect((await spoke.pull()).status).toBe(404);
	} finally {
		central.db.close();
		spoke.db.close();
	}
});

test('pages a fixed snapshot and discards it if an item is withdrawn', async () => {
	const fixture = hub();
	try {
		for (let index = 0; index < 110; index++)
			fixture.item('fixture' + String(index).padStart(3, '0'), {
				title: 'Fixture item ' + index,
				status: 'open'
			});
		const first = await pullJson(fixture);
		expect(first.rows).toHaveLength(100);
		expect(first.cursor).toBeNull();
		expect(first.continuation).toEqual(expect.any(String));
		fixture.item('fixture100', { status: 'done' });
		const final = await pullJson(fixture, '&continuation=' + first.continuation);
		expect(final.rows).toHaveLength(10);
		expect(final.rows[0]).toMatchObject({ id: 'fixture100', status: 'open' });
		expect(final.snapshotId).toBe(first.snapshotId);
		const changed = await pullJson(fixture, '&cursor=' + final.cursor);
		expect(changed.operations).toMatchObject([{ id: 'fixture100', row: { status: 'done' } }]);
		fixture.item('fixture105', { sensitive: true });
		const reset = await pullJson(fixture, '&continuation=' + first.continuation);
		expect(reset).toEqual({ kind: 'reset', reason: 'snapshot' });
	} finally {
		fixture.db.close();
	}
});

const intentId = (position: number) => '00000000-0000-4000-8000-00000000000' + position;

async function proveAttentionConflict(
	fixture: ReturnType<typeof hub>,
	before: { cursor: string; rows: { attentionRevision: number }[] }
) {
	const send = (position: number, action: string, text: string, revision: number) =>
		writeJson(fixture, { intentId: intentId(position), action, text, revision });
	const flag = await send(2, 'flag', 'First question', before.rows[0].attentionRevision);
	expect(flag).toMatchObject({ status: 'accepted' });
	const flagged = await pullJson(fixture, '&cursor=' + before.cursor);
	const rev = flagged.operations[0].row.attentionRevision;
	const replacement = { needs_daniel: 1, resolved: 0, question: 'New question' };
	fixture.item('fixture001', replacement, 'Chief of Staff');
	const conflict = await send(3, 'answer', 'An answer', rev);
	expect(conflict).toMatchObject({ status: 'conflict', reason: 'attention' });
	const current = await pullJson(fixture);
	expect(current.rows[0].flag).toMatchObject({ state: 'open', question: 'New question' });
	const accepted = await send(4, 'answer', 'An answer', current.rows[0].attentionRevision);
	expect(accepted).toMatchObject({ status: 'accepted' });
	const resolved = await pullJson(fixture);
	expect(resolved.rows[0].flag).toMatchObject({ state: 'resolved', question: 'New question' });
}

test('commits scoped phone notes and answers with durable receipts and flag comparisons', () =>
	measureWorkload('service.projects-sessions-tracker-phone-replica', 'queued-writes', async () => {
		const fixture = hub();
		try {
			fixture.item('fixture001', { title: 'Review task', status: 'open' });
			const note = { intentId: intentId(1), action: 'note', text: 'From the phone' };
			expect((await fixture.write(note, '')).status).toBe(403);
			expect((await fixture.write(note, phoneWrite.token, 'other-phone')).status).toBe(403);
			const saved = { intentId: note.intentId, status: 'accepted' };
			expect(await writeJson(fixture, note)).toEqual(saved);
			fixture.restart();
			expect(await writeJson(fixture, note)).toEqual(saved);
			const before = await pullJson(fixture);
			expect(before.rows[0].notes).toMatchObject([{ text: note.text }]);
			await proveAttentionConflict(fixture, before);
		} finally {
			fixture.db.close();
		}
	}));
