import { afterEach, expect, test, vi } from 'vitest';
import { createHomeChatWriter } from '../../../desktop/src/lib/development-tooling/desktop-initialization/tracker-overview-publisher/createHomeChatWriter';
import { createHomeSnapshotReader } from '../../../desktop/src/lib/development-tooling/desktop-initialization/tracker-overview-publisher/createHomeSnapshotReader';
import { buildAddTaskMessage } from '../../src/components/projects-sessions/builtTasksDuetActions';
import {
	filterTaskBoard,
	personalTaskSession,
	projectTaskBoard,
	resolveTaskDetail
} from '../../src/lib/factories/TasksFactory';
import { LinkedHomeService } from '../../src/services/networking-security/LinkedHomeService';
import type { BrowserComputerService } from '../../src/services/networking-security/BrowserComputerService';
import type { BrowserApi } from '../../src/utils/browserApi';
import type { DuetTaskItem } from '../../src/built/components/tasks-duet/duetTasks.types';
import { artwork, liveTracker } from '../support/liveTracker';
import { OWNER } from '../support/trackerOverviewFixture';

const PRIVATE_ITEMS = [
	['priv-personal', { title: 'Private personal note', agent: 'personal', status: 'open' }],
	['priv-family', { title: 'Private family errand', agent: 'family', status: 'open' }],
	['priv-doc', { title: 'Private doc follow-up', agent: 'doc', status: 'open' }],
	['priv-secret', { ...artwork, title: 'Sensitive work item', sensitive: true }]
] as const;

afterEach(() => {
	vi.unstubAllGlobals();
});

function linkedHomeFixture(tracker: ReturnType<typeof liveTracker>) {
	vi.stubGlobal('fetch', tracker.fetcher);
	const read = createHomeSnapshotReader(undefined, []);
	const write = createHomeChatWriter(tracker.fetcher);
	const wire = (value: unknown) => JSON.parse(JSON.stringify(value));
	const link = {
		home: async () => wire(await read()),
		chat: async (input: unknown) => wire(await write(wire(input), 'web')),
		close: () => undefined
	} as unknown as BrowserComputerService;
	const api = {
		get: async () => ({ computers: [{ hostId: 'a'.repeat(64), name: 'Mac', online: true }] })
	} as unknown as BrowserApi;
	return new LinkedHomeService(api, OWNER.id, () => link);
}

function privateSessionFixture(title: string) {
	const privateRows: DuetTaskItem[] = [];
	const ids: string[] = [];
	const row = (id: string, done: boolean) => ({
		id,
		title,
		createdAt: '2026-12-20T09:00:00.000Z',
		done
	});
	const call = vi
		.fn()
		.mockResolvedValueOnce({ version: 1, status: 'ready', tasks: [] })
		.mockRejectedValueOnce(new Error('offline'))
		.mockImplementationOnce(async ({ id }) => {
			ids.push(id);
			return { version: 1, status: 'ready', tasks: [row(id, false)] };
		})
		.mockImplementationOnce(async ({ id }) => ({
			version: 1,
			status: 'ready',
			tasks: [row(id, true)]
		}));
	const session = personalTaskSession('personal', call, (rows) => {
		privateRows.splice(0, privateRows.length, ...rows);
	})!;
	return { session, call, ids, privateRows };
}

function assertPersonalIsolation(
	base: Parameters<typeof projectTaskBoard>[0],
	expected: {
		createdTitle: string;
		privateTitle: string;
		privateRows: DuetTaskItem[];
		privateId: string;
	}
) {
	const { createdTitle, privateTitle, privateRows, privateId } = expected;
	const state = { doneIds: [], answeredIds: [], localReplies: {} };
	const work = projectTaskBoard({ ...base, scope: 'work' }, state, privateRows);
	const both = projectTaskBoard({ ...base, scope: 'both' }, state, privateRows);
	expect(work.filter((t) => t.title === createdTitle)).toMatchObject([
		{ project: 'harness', scope: 'work' }
	]);
	expect(both.some((t) => t.title === createdTitle)).toBe(true);
	for (const board of [work, both]) {
		expect(JSON.stringify(board)).not.toContain(privateTitle);
		expect(JSON.stringify(board)).not.toContain(privateId);
	}
	const forged: DuetTaskItem = { ...privateRows[0], id: 'forged', title: 'Leak', scope: 'work' };
	const personal = projectTaskBoard({ ...base, scope: 'personal' }, state, [
		privateRows[0],
		privateRows[0],
		forged
	]);
	expect(personal).toMatchObject([{ scope: 'personal', title: privateTitle }]);
	expect(
		filterTaskBoard(personal, null, '').columns.find((c) => c.id === 'todo')?.tasks
	).toHaveLength(1);
	const switched = resolveTaskDetail({
		tasks: work,
		scope: 'work',
		selectedId: privateRows[0].id,
		desktopSplit: false
	});
	expect(switched.selectedTask).toBeNull();
}

test('Work create/readback isolates private Tracker items and signed-in Personal rows', async () => {
	const tracker = liveTracker();
	const home = linkedHomeFixture(tracker);
	try {
		tracker.store.appendLocal({ itemId: 'work-seed', fields: artwork });
		for (const [itemId, fields] of PRIVATE_ITEMS) tracker.store.appendLocal({ itemId, fields });

		const createdTitle = 'Verify real TasksFactory roundtrip';
		const message = buildAddTaskMessage(createdTitle, 'harness', 'work')!;
		await home.read();
		const receipt = { id: message.id, status: 'sent' as const };
		expect(await home.chat(message)).toEqual(receipt);
		expect(await home.chat(message)).toEqual(receipt);
		expect(tracker.asked).not.toContain('/messages');

		const liveOverview = (await home.read()).snapshot?.liveOverview;
		expect(liveOverview?.board).toBeDefined();
		for (const [hidden] of PRIVATE_ITEMS)
			expect(JSON.stringify(liveOverview)).not.toContain(hidden);

		const privateTitle = 'Signed-in private errand';
		const { session, call, ids, privateRows } = privateSessionFixture(privateTitle);
		expect(await session.load()).toBe(true);
		expect(await session.create(privateTitle)).toBe(false);
		expect(await session.create(privateTitle)).toBe(true);
		expect(call.mock.calls[1][0].id).toBe(ids[0]);
		expect(call.mock.calls[2][0].id).toBe(ids[0]);

		const base = {
			scope: 'work' as const,
			liveOverview,
			openAsks: [],
			pastDue: [],
			schedule: [],
			now: Date.now()
		};
		assertPersonalIsolation(base, {
			createdTitle,
			privateTitle,
			privateRows,
			privateId: ids[0]
		});

		expect(await session.change(privateRows[0], 'complete')).toBe(true);
		expect(privateRows[0]).toMatchObject({ state: 'done', options: [{ id: 'reopen' }] });
		session.close();
	} finally {
		home.close();
		tracker.close();
	}
});
