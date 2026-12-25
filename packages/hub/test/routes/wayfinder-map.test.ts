import { afterEach, expect, test, vi } from 'vitest';
import { GET } from '../../src/routes/api/maps/[task]/+server';
import { POST as approve } from '../../src/routes/api/maps/[task]/approve/+server';
import { POST as answer } from '../../src/routes/api/maps/[task]/tickets/[id]/answer/+server';
const mocks = vi.hoisted(() => ({ resolve: vi.fn(), home: vi.fn() }));
vi.mock('../../src/routes/api/tracker-overview/trackerOverviewPolicy', () => ({
	overviewSessions: () => ({ resolve: mocks.resolve })
}));
vi.mock('../../src/routes/api/hub-home/homeStore', () => ({ readPublishedHome: mocks.home }));
afterEach(() => {
	vi.unstubAllGlobals();
});
const root = 'https://hub.example/api/maps/task';
const issues = 'https://github.com/team/project/issues/';
const api = 'https://api.github.com/repos/team/project/issues/';
const time = '2026-12-01T00:00:00Z';
function issue(number: number, label: string) {
	return {
		number,
		title: 'Issue ' + number,
		body: '## Destination\nShip\n## Decisions so far\nOne\n## Not yet specified\nTwo',
		html_url: issues + number,
		updated_at: time,
		labels: [{ name: 'wayfinder:' + label }],
		assignees: [{ login: 'worker' }],
		state: 'open'
	};
}
function storage() {
	const rows = new Map();
	return {
		head: async (key: string) => rows.get(key),
		get: async (key: string) => rows.get(key),
		put: async (key: string, value: string, options?: R2PutOptions) => {
			if (
				options?.onlyIf instanceof Headers &&
				options.onlyIf.get('If-None-Match') === '*' &&
				rows.has(key)
			)
				return null;
			const row = { text: async () => value, customMetadata: options?.customMetadata };
			rows.set(key, row);
			return row;
		}
	};
}
function githubFixture() {
	const map = issue(1, 'map');
	const child = issue(2, 'grilling');
	const host = { status: 200, wrongReceipt: false, failClose: false, comment: '', closed: false };
	const fetcher = vi.fn(async (url: string, init: RequestInit) => {
		if (host.status !== 200) return new Response(null, { status: host.status });
		if (url === 'https://api.github.com/user') return Response.json({ id: 9, login: 'bot' });
		if (url === api + '1') return Response.json(map);
		if (url === api + '1/sub_issues?per_page=100') return Response.json([child]);
		if (url === api + '2') {
			if (init.method === 'PATCH' && !host.failClose) host.closed = true;
			return Response.json(
				host.closed ? { ...child, state: 'closed', state_reason: 'completed' } : child
			);
		}
		return commentReply(url, init);
	});
	function commentReply(url: string, init: RequestInit) {
		if (![api + '1/comments', api + '2/comments', api + 'comments/12'].includes(url))
			throw new Error();
		if (init.method === 'POST') host.comment = JSON.parse(String(init.body)).body;
		const id = host.comment.startsWith('Approved') ? 1 : 2;
		const html_url = issues + id + '#issuecomment-12';
		return Response.json(
			{ html_url, id: 12, user: { id: 9 }, body: host.wrongReceipt ? 'different' : host.comment },
			{ status: init.method === 'POST' ? 201 : 200 }
		);
	}
	vi.stubGlobal('fetch', fetcher);
	return { map, child, host, fetcher };
}
function setup() {
	mocks.resolve.mockResolvedValue({
		actor: { id: 'owner' },
		resource: 'projects',
		kind: 'browser'
	});
	mocks.home.mockResolvedValue({ plans: [{ id: 'task', project: 'project', updatedAt: time }] });
	const binding = {
		task: 'task',
		project: 'project',
		repo: 'team/project',
		map: 1,
		account: 'bot',
		userId: 9,
		write: true,
		token: 'synthetic'
	};

	const { map, child, host, fetcher } = githubFixture();
	const bucket = storage();
	function event(path = '', data?: unknown) {
		const request = new Request(
			root + path,
			data === undefined
				? {}
				: {
						method: 'POST',
						headers: { origin: 'https://hub.example', 'content-type': 'application/json' },
						body: JSON.stringify(data)
					}
		);
		const env = {
			CACHE: bucket,
			HARNESS_PUBLIC_ORIGIN: 'https://hub.example',
			HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID: 'owner',
			HARNESS_WAYFINDER_MAPS: JSON.stringify([binding])
		};
		return { request, platform: { env } as unknown as App.Platform };
	}
	const read = async () => (await (await GET(event())).json()) as Record<string, unknown>;
	return { event, read, fetcher, binding, map, child, host };
}
test('reads real map sections and owners and serves only dated read-only fallback on outage', async () => {
	const { read, event, host } = setup();
	const snapshot = await read();
	expect(snapshot).toMatchObject({
		destination: 'Ship',
		decisions: 'One',
		openQuestions: 'Two',
		tickets: [{ id: 2, assignees: ['worker'] }],
		canWrite: true,
		stale: false,
		approved: false
	});
	expect(JSON.stringify(snapshot)).not.toContain('synthetic');
	host.status = 503;
	expect(await read()).toEqual({ ...snapshot, stale: true, canWrite: false });
	expect(
		(await approve(event('/approve', { confirmed: true, revision: snapshot.revision }))).status
	).toBe(503);
	host.status = 403;
	expect(await read()).toEqual({ error: 'unavailable' });
});
test('rejects absent, scoped and foreign sessions, mismatched plan and repo overrides before GitHub', async () => {
	const { event, binding, fetcher } = setup();
	for (const session of [
		null,
		{ actor: { id: 'owner' }, resource: 'project:x' },
		{ actor: { id: 'other' }, resource: 'projects' }
	]) {
		mocks.resolve.mockResolvedValueOnce(session);
		expect((await GET(event())).status).toBe(404);
	}
	for (const kind of ['browser', 'native']) {
		mocks.resolve.mockResolvedValueOnce({ actor: { id: 'owner' }, resource: 'reviews', kind });
		expect(await (await GET(event())).json()).toEqual({ error: 'not-found' });
	}
	expect((await GET(event('?repo=evil'))).status).toBe(404);
	binding.project = 'another';
	expect((await GET(event())).status).toBe(404);
	expect(fetcher).not.toHaveBeenCalled();
});
test('requires explicit write scope, confirmation, revision and an open child', async () => {
	const { read, event, binding, child, fetcher } = setup();
	const { revision } = await read();
	const data = { revision, confirmed: true };
	binding.write = false;
	expect((await approve(event('/approve', data))).status).toBe(403);
	binding.write = true;
	for (const extra of [{ confirmed: false }, { actor: 'owner' }, { repo: 'x/y' }]) {
		expect((await approve(event('/approve', { ...data, ...extra }))).status).toBe(400);
	}
	expect(
		(await answer(event('/tickets/3/answer', { ...data, close: true, answer: 'yes' }))).status
	).toBe(409);
	expect((await answer(event('/tickets/2/answer', { ...data, answer: 'yes' }))).status).toBe(400);
	child.title = 'Changed';
	expect((await approve(event('/approve', data))).status).toBe(409);
	child.state = 'closed';
	const closed = { ...data, revision: (await read()).revision, close: true, answer: 'yes' };
	expect((await answer(event('/tickets/2/answer', closed))).status).toBe(409);
	expect(fetcher.mock.calls.every(([, init]) => init.method === 'GET')).toBe(true);
});
test('one concurrent approval wins with a verified GitHub receipt', async () => {
	const { event, read, fetcher, map } = setup();
	const data = { revision: (await read()).revision, confirmed: true };
	const results = await Promise.all([
		approve(event('/approve', data)),
		approve(event('/approve', data))
	]);
	expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
	expect((await read()).approved).toBe(true);
	map.body = '## Destination\nChanged';
	expect((await read()).approved).toBe(false);
	expect(fetcher.mock.calls.filter(([, init]) => init.method === 'POST')).toHaveLength(1);
});
test('answers and verifies both the comment and completed state', async () => {
	const { read, event, host } = setup();
	const result = await answer(
		event('/tickets/2/answer', {
			revision: (await read()).revision,
			confirmed: true,
			close: true,
			answer: 'Yes'
		})
	);
	expect(await result.json()).toEqual({
		receipt: { issue: 2, url: issues + '2#issuecomment-12', closed: true }
	});
	expect(host.comment).toBe('Yes\n\n[ai-generated]');
	expect(host.closed).toBe(true);
});
test.each(['wrongReceipt', 'failClose'] as const)(
	'uncertain %s never succeeds or retries',
	async (fault) => {
		const { read, event, host } = setup();
		host[fault] = true;
		const data = { revision: (await read()).revision, confirmed: true, close: true, answer: 'Yes' };
		const send = () => answer(event('/tickets/2/answer', data));
		expect((await send()).status).toBe(503);
		expect(host.closed).toBe(false);
		expect((await send()).status).toBe(409);
	}
);
