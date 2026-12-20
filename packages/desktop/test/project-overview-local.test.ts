import { expect } from '../../../test/verificationExpect';
import { test, vi } from 'vitest';
import type { OverviewSnapshot } from '../../reports/src/lib/projects-sessions/project-overview/projectOverview.types';
import { remoteFixture } from './remote-fixture';
import { localFixture } from './local-transport-fixture';
import { prepareFeedback } from '../../hub/src/lib/factories/FeedbackServerFactory';
import { liveTracker } from '../../hub/test/support/liveTracker';
import { createHomeChatWriter } from '../src/lib/development-tooling/desktop-initialization/tracker-overview-publisher/createHomeChatWriter';

const reader = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock('../../reports/src/lib/projects-sessions/project-overview/readProjectOverview', () => ({
	readProjectOverview: reader.read
}));

/** A synthetic tracker snapshot: one project, one in-progress item, no live session. */
const item = {
	id: 'fixture-item-1',
	title: 'Synthetic item',
	status: 'in_progress',
	updatedAt: '2026-11-20T09:00:00.000Z',
	due: null,
	live: false,
	stale: false
};
const snapshot: OverviewSnapshot = {
	status: 'ready',
	projects: [
		{
			agent: 'fixture-project',
			state: 'quiet',
			liveSessions: 0,
			counts: { open: 0, in_progress: 1, blocked: 0, done: 0 },
			items: [item as never],
			attention: null,
			blocked: null,
			milestone: null,
			updatedAt: '2026-11-20T09:00:00.000Z'
		}
	],
	machines: [{ name: 'fixture-computer', status: 'ok' }],
	liveSessions: 0
};

/** The refusal code of a request, or `accepted`. */
const outcome = (
	client: { request: (method: never, input?: Record<string, unknown>) => Promise<unknown> },
	method: string,
	input: Record<string, unknown> = {}
) =>
	client.request(method as never, input).then(
		() => 'accepted',
		(error: { code?: string }) => error.code ?? 'threw'
	);

test('the window reads the fixed local tracker with no argument and receives its snapshot', async () => {
	reader.read.mockReset();
	reader.read.mockResolvedValue(snapshot);
	const f = await localFixture(),
		client = f.connect(f.window());
	expect(await client.request('projectOverview')).toEqual(snapshot);
	expect(reader.read).toHaveBeenCalledTimes(1);
	expect(reader.read.mock.calls[0]).toEqual([]);
}, 30000);

test('an epoch is the only protocol field a read accepts, and nothing else reaches the tracker', async () => {
	reader.read.mockReset();
	reader.read.mockResolvedValue(snapshot);
	const f = await localFixture(),
		client = f.connect(f.window());
	expect(await outcome(client, 'projectOverview', { epoch: 'session-epoch' })).toBe('accepted');
	expect(reader.read.mock.calls[0]).toEqual([]);
	for (const input of [
		{ url: 'http://127.0.0.1:1/' },
		{ projectId: 'fixture-project' },
		{ path: '/etc/passwd' },
		{ fetch: true }
	]) {
		await expect(client.request('projectOverview', input)).rejects.toThrow();
	}
	expect(reader.read).toHaveBeenCalledTimes(1);
}, 30000);

test('a tracker that cannot be read answers unavailable, not a snapshot of nothing', async () => {
	reader.read.mockReset();
	reader.read.mockResolvedValue({ status: 'unavailable' });
	const f = await localFixture(),
		client = f.connect(f.window());
	expect(await client.request('projectOverview')).toEqual({ status: 'unavailable' });
}, 30000);

test('paired phones and devices are refused the overview', async () => {
	reader.read.mockReset();
	const f = await remoteFixture(),
		{ client } = await f.device().connect();
	expect(await outcome(client as never, 'projectOverview')).toBe('method-denied');
	expect(reader.read).not.toHaveBeenCalled();
}, 30000);

test.each([
	'Toolbar covers the filter',
	'Toolbar covers the filter. The last two rows disappear when the keyboard opens on a narrow phone.'
])('local Tracker matches design feedback by report and journals its context: %s', async (note) => {
	const tracker = liveTracker();
	try {
		tracker.store.appendLocal({
			itemId: 'review1',
			fields: { title: 'Hub design review', agent: 'harness', status: 'ignored' }
		});
		const prepare = (note: string) =>
			prepareFeedback(
				{ id: crypto.randomUUID(), category: 'design', route: '/tasks', note },
				'owner'
			);
		const intent = (await prepare(note))!;
		const write = createHomeChatWriter(tracker.fetcher);
		const receipt = await write(intent);
		expect(receipt.status).toBe('sent');
		const saved = tracker.items.getStored(receipt.messageId!);
		expect(saved.title).toBe('Toolbar covers the filter');
		expect(tracker.store.opsSince(0, 10)).toMatchObject([
			{ fields: { status: 'ignored' } },
			{ fields: { notes: intent.text, owner: 'Hub feedback', agent: 'harness' } }
		]);
		expect((await write(await prepare(note))).status).toBe('refused');
		expect((await write(await prepare('Hub design review'))).status).toBe('refused');
		const partial = async () => Response.json({ ...saved, notes: note }, { status: 201 });
		expect(
			(await createHomeChatWriter(Object.assign(partial, { preconnect: vi.fn() }))(intent)).status
		).toBe('unconfirmed');
	} finally {
		tracker.close();
	}
});
