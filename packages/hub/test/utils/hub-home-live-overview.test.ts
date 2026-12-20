import { createHomeChatWriter } from '../../../desktop/src/lib/development-tooling/desktop-initialization/tracker-overview-publisher/createHomeChatWriter';
import { createHomeSnapshotReader } from '../../../desktop/src/lib/development-tooling/desktop-initialization/tracker-overview-publisher/createHomeSnapshotReader';
import { buildAddTaskMessage } from '../../src/components/projects-sessions/builtTasksDuetActions';
import { projectTaskBoard } from '../../src/lib/factories/TasksFactory';
import type { BrowserComputerService } from '../../src/services/networking-security/BrowserComputerService';
import { LinkedHomeService } from '../../src/services/networking-security/LinkedHomeService';
import type { BrowserApi } from '../../src/utils/browserApi';
import { artwork, liveTracker } from '../support/liveTracker';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { recordedTracker, type RecordedTracker } from '../support/recordedTracker';
import { recordedMacAnswer } from '../support/recordedTrackerMac';

let tracker: RecordedTracker;
const now = () => Date.parse(tracker.recordedAt);

beforeEach(() => {
	tracker = recordedTracker();
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(now());
});
afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

async function rows() {
	const answer = await recordedMacAnswer(tracker);
	return (answer.liveOverview?.projects ?? []).flatMap(
		(project: { rows: Record<string, unknown>[] }) => project.rows
	) as Record<string, unknown>[];
}

const liveRuns = () => tracker.runs.filter((run) => run.ended_at === null);
const itemOf = (id: string) => tracker.items.find((item) => item.id === id)!;
const rowOf = async (itemId: string) => (await rows()).find((row) => row.itemId === itemId);

function nonWorkItems() {
	const fields = { status: 'open' as const, due: tracker.recordedAt, auto: null };
	return [
		{ ...tracker.items[0], ...fields, id: 'boardidea1', kind: 'plan' },
		{ ...tracker.items[0], ...fields, id: 'boardrem1', kind: 'reminder' },
		{ ...tracker.items[0], ...fields, id: 'boardlife1', owner: 'Daniel', kind: 'task' }
	];
}

describe('what the linked Mac reports', () => {
	test('every live run of every computer is one row with its recorded facts', async () => {
		const running = (await rows()).filter((row) => row.state === 'running');

		expect(running).toHaveLength(liveRuns().length);
		for (const run of liveRuns()) {
			const item = itemOf(run.item_id);
			expect(running.find((row) => row.itemId === run.item_id)).toMatchObject({
				stage: item.stage,
				status: item.status,
				owner: item.owner,
				computer: run.node,
				model: run.effort ? `${run.model}:${run.effort}` : run.model,
				startedAt: new Date(run.started_at!).toISOString(),
				updatedAt: new Date(item.updated_at).toISOString()
			});
		}
		expect(new Set(running.map((row) => row.computer))).toEqual(
			new Set(['studio-mac', 'travel-mac'])
		);
	});

	test('every Tracker project is listed with its own counts', async () => {
		const otherItems = nonWorkItems();
		tracker.items.push(...otherItems);
		const answer = await recordedMacAnswer(tracker);
		const projects = answer.liveOverview?.projects ?? [];

		expect(new Set(projects.map((project: { agent: string }) => project.agent))).toEqual(
			new Set(tracker.items.map((item) => item.agent))
		);
		for (const project of projects) {
			const own = tracker.items.filter((item) => item.agent === project.agent);
			expect(project.counts.blocked).toBe(own.filter((item) => item.status === 'blocked').length);
			expect(project.counts.open).toBe(own.filter((item) => item.status === 'open').length);
		}
		expect(answer.liveOverview?.readAt).toBe(tracker.recordedAt);
		const { board } = answer.liveOverview!;
		const todo = board.cards.filter(({ column }: { column: string }) => column === 'todo');
		const nonWork = new Set(otherItems.map(({ id }) => id));
		expect(todo.filter(({ row }: { row: { itemId: string } }) => nonWork.has(row.itemId))).toEqual(
			[]
		);
		expect(board.counts.reduce((sum: number, count: { todo: number }) => sum + count.todo, 0)).toBe(
			todo.length
		);
	});

	test('the stage is the one Tracker records, never one guessed from status', async () => {
		const [first, second] = liveRuns();
		itemOf(first.item_id).stage = 'design';
		itemOf(second.item_id).stage = null;

		expect((await rowOf(first.item_id))?.stage).toBe('design');
		expect((await rowOf(second.item_id))?.stage).toBeNull();
	});
});

describe('what the Mac reports about work that is not simply running', () => {
	test('ended work shows a block or a numbered retry', async () => {
		const live = new Set(liveRuns().map((run) => run.item_id));
		const idle = tracker.items.find((item) => item.status === 'in_progress' && !live.has(item.id))!;
		const waiting = tracker.items.find((item) => item.status === 'open' && !live.has(item.id))!;
		tracker.runs = tracker.runs.filter((run) => ![idle.id, waiting.id].includes(run.item_id));
		idle.status = 'blocked';
		idle.blocked_reason = 'Waiting on Daniel';
		waiting.auto = 'launch-requested';
		tracker.runs.push({
			...liveRuns()[0],
			id: 2000,
			item_id: waiting.id,
			state: 'queued',
			started_at: null,
			queued_at: now()
		});

		expect(await rowOf(idle.id)).toMatchObject({
			state: 'blocked',
			startedAt: null,
			now: 'Blocked: Waiting on Daniel'
		});
		expect(await rowOf(waiting.id)).toMatchObject({ state: 'queued', runId: 2000 });
	});

	test('a run that ended in the last day keeps its recorded outcome', async () => {
		const ended = tracker.runs.find(
			(run) => run.ended_at !== null && !liveRuns().some((live) => live.item_id === run.item_id)
		)!;
		itemOf(ended.item_id).status = 'done';
		ended.ended_at = now() - 60_000;
		ended.outcome = 'timed_out';
		tracker.runs = tracker.runs.filter((run) => run === ended || run.item_id !== ended.item_id);

		expect(await rowOf(ended.item_id)).toMatchObject({ state: 'finished', outcome: 'timed_out' });
		ended.ended_at = now() - 25 * 3_600_000;
		expect(await rowOf(ended.item_id)).toBeUndefined();
	});

	test('a run on an offline computer is not called running', async () => {
		tracker.machines = [{ node: 'travel-mac', status: 'offline' }];
		const travelling = liveRuns().filter((run) => run.node === 'travel-mac');
		const listed = (await rows()).filter((row) => row.state === 'offline');

		expect(travelling.length).toBeGreaterThan(0);
		expect(listed).toHaveLength(travelling.length);
	});

	test('a private item is left out and its live run is only counted', async () => {
		const secret = liveRuns()[0];
		itemOf(secret.item_id).sensitive = true;
		const answer = await recordedMacAnswer(tracker);

		expect(JSON.stringify(answer.liveOverview)).not.toContain(secret.item_id);
		expect(answer.liveOverview?.hiddenRuns).toBe(1);
	});
});

test('Work composer writes once and a fresh linked Home read returns the task to TasksFactory', async () => {
	const isolated = liveTracker();
	vi.stubGlobal('fetch', isolated.fetcher);
	const read = createHomeSnapshotReader(undefined, []);
	const write = createHomeChatWriter(isolated.fetcher);
	const wire = (value: unknown) => JSON.parse(JSON.stringify(value));
	const connection = {
		home: async () => wire(await read()),
		chat: async (input: unknown) => wire(await write(wire(input), 'web')),
		close: () => undefined
	} as unknown as BrowserComputerService;
	const api = {
		get: async () => ({ computers: [{ hostId: 'a'.repeat(64), name: 'Mac', online: true }] })
	} as unknown as BrowserApi;
	const home = new LinkedHomeService(api, 'actor', () => connection);
	try {
		isolated.store.appendLocal({ itemId: 'owned1', fields: artwork });
		const title = 'Check the release notes';
		const message = buildAddTaskMessage(title, 'harness', 'work')!;
		expect(await home.chat(message)).toBeNull();
		await home.read();
		const receipt = { id: message.id, status: 'sent' };
		expect(await home.chat(message)).toEqual(receipt);
		expect(await home.chat(message)).toEqual(receipt);
		const { snapshot } = await home.read();
		const liveOverview = snapshot?.liveOverview;
		expect(liveOverview?.board).toBeDefined();
		const tasks = projectTaskBoard(
			{ scope: 'work', liveOverview, openAsks: [], pastDue: [], schedule: [], now: now() },
			{ doneIds: [], answeredIds: [], localReplies: {} }
		);
		expect(tasks.filter((task) => task.title === title)).toMatchObject([
			{ project: 'harness', scope: 'work' }
		]);
		expect(isolated.asked).not.toContain('/messages');
	} finally {
		home.close();
		isolated.close();
	}
});
