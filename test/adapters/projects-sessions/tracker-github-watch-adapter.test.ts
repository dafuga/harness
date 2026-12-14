import { DatabaseSync } from 'node:sqlite';
import { expect, it, vi } from 'vitest';
import { TrackerGithubWatchAdapter } from '../../../src/adapters/projects-sessions/TrackerGithubWatchAdapter';
import { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerWatchRepository } from '../../../src/repositories/projects-sessions/TrackerWatchRepository';
import type { TrackerWatch } from '../../../src/repositories/projects-sessions/TrackerWatchRepository.types';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import { TrackerWatchPollService } from '../../../src/services/projects-sessions/TrackerWatchPollService';
import { TrackerWatchService } from '../../../src/services/projects-sessions/TrackerWatchService';

const now = () => Date.UTC(2026, 11, 1);
const criteria = { repo: 'org/project', issueNumber: 42 };
const watch: TrackerWatch = {
	id: 'watch',
	itemId: 'abc1230000',
	account: 'me',
	channel: 'github',
	criteria,
	state: 'active',
	createdAt: now(),
	updatedAt: now(),
	triggeredAt: null,
	cursor: null,
	oneShot: false,
	unblockOnReply: true
};
function comment(id: number, login = 'alice') {
	return {
		id,
		user: { login, type: 'User' },
		created_at: new Date(now() + 1000).toISOString(),
		body: 'Approved. OTP: 123456'
	};
}

function fixture(responses: Response[]) {
	const request = vi.fn(async (_url: string, _init: RequestInit) => {
		const next = responses.shift();
		if (!next) throw new Error('unexpected request');
		return next;
	});
	const adapter = new TrackerGithubWatchAdapter({
		account: 'me',
		repo: criteria.repo,
		request,
		now
	});
	return { adapter, request };
}

it('scopes reads and excludes old, self, bot, duplicate and nonmatching authors', async () => {
	const replies = [
		comment(1, 'ME'),
		comment(2, 'build[bot]'),
		comment(3, 'alice2'),
		comment(4),
		comment(4),
		{ ...comment(5), created_at: new Date(now() - 1000).toISOString() }
	];
	const { adapter, request } = fixture([
		Response.json(replies),
		new Response(null, { status: 404 }),
		new Response(null, { status: 404 })
	]);
	const scoped = { ...watch, criteria: { ...criteria, sender: 'Alice' } };
	const result = await adapter.poll([
		{ ...watch, state: 'paused' },
		{ ...watch, account: 'other' },
		{ ...watch, criteria: { ...criteria, repo: 'org/other' } },
		scoped
	]);
	expect(request).toHaveBeenCalledTimes(3);
	expect(request.mock.calls[0][0]).toBe(
		'https://api.github.com/repos/org/project/issues/42/comments?per_page=100&page=1'
	);
	expect(result.events).toHaveLength(1);
	expect(result.events[0].redacted.summary).toContain(
		'https://github.com/org/project/issues/42#issuecomment-4'
	);
	expect(JSON.stringify(result)).not.toContain('123456');
});

it('keeps inline comments and submitted reviews distinct, skips pending reviews, and revalidates on restart', async () => {
	const review = {
		...comment(7),
		submitted_at: comment(7).created_at,
		body: null,
		state: 'APPROVED'
	};
	const pages = [
		[],
		[comment(7)],
		[review, { ...review, id: 8, submitted_at: null, state: 'PENDING' }]
	];
	const first = await fixture(
		pages.map((rows) => Response.json(rows, { headers: { etag: '"v1"' } }))
	).adapter.poll([watch]);
	expect(first.events.map((m) => m.event.subject)).toEqual([
		'https://github.com/org/project/pull/42#discussion_r7',
		'https://github.com/org/project/pull/42#pullrequestreview-7'
	]);
	expect(first.events[1].redacted.summary).toContain('APPROVED');
	const { adapter, request } = fixture([
		new Response(null, { status: 304 }),
		new Response(null, { status: 304 }),
		Response.json([review])
	]);
	const again = await adapter.poll([{ ...watch, cursor: first.cursors.watch }]);
	expect(again.events).toEqual([]);
	expect(again.error).toBeUndefined();
	for (const [, init] of request.mock.calls)
		expect(new Headers(init.headers).get('if-none-match')).toBe('"v1"');
});

it.each([403, 429])('backs off on HTTP %i without committing partial pages', async (status) => {
	const { adapter } = fixture([
		Response.json([comment(1)]),
		new Response('private', {
			status,
			headers:
				status === 403
					? { 'x-ratelimit-reset': String(now() / 1000 + 30) }
					: { 'retry-after': '30' }
		})
	]);
	expect(await adapter.poll([watch])).toEqual({
		events: [],
		cursors: {},
		retryAfterMs: 30000,
		error: { retryable: true, message: 'GitHub HTTP ' + status }
	});
});

it('delivers only opted-in bot replies through the poll service and unblocks once', async () => {
	const db = new DatabaseSync(':memory:');
	try {
		const store = new TrackerPersistenceService(db, 'daniel-primary-mbp', { now });
		const items = new TrackerItemReadRepository(db, now);
		const repo = new TrackerWatchRepository(db);
		repo.initialize();
		const watches = new TrackerWatchService(store, items, repo, { now });
		store.appendLocal({
			itemId: watch.itemId,
			fields: { title: 'Await review', status: 'blocked', blocked_reason: 'review' }
		});
		watches.add({
			itemId: watch.itemId,
			channel: 'github',
			criteria: { ...criteria, sender: 'build[bot]' },
			oneShot: false,
			unblockOnReply: true
		});
		const replies = [comment(9, 'build[bot]')];
		const { adapter } = fixture(
			[replies, [], [], replies, [], []].map((rows) => Response.json(rows))
		);
		const notify = vi.fn();
		const service = new TrackerWatchPollService(repo, watches, {
			lease: { owner: 'fixture', tryAcquire: () => () => {} },
			now,
			adapters: [adapter],
			notify
		});
		expect((await service.pollOnce()).delivered).toBe(1);
		expect((await service.pollOnce()).delivered).toBe(0);
		expect(notify).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({ unblocked: true, summary: expect.stringContaining('Approved') })
		);
		expect(JSON.stringify(notify.mock.calls)).not.toContain('123456');
	} finally {
		db.close();
	}
});

it('ignores self and bots by default, with an explicit self opt-in', async () => {
	const rows = [
		comment(1, 'ME'),
		comment(2, 'robot[bot]'),
		{ ...comment(3), user: { login: 'bot', type: 'Bot' } },
		comment(4)
	];
	const { adapter } = fixture([rows, [], [], rows, [], []].map((page) => Response.json(page)));
	const self = { ...watch, id: 'self', criteria: { ...criteria, sender: 'me' } };
	const result = await adapter.poll([watch, self]);
	expect(result.events.map((m) => m.event.sender)).toEqual(['alice', 'ME']);
});

it('checks later pages even if the first is unchanged and ignores external link destinations', async () => {
	const page = Response.json([comment(1)], {
		headers: { etag: '"one"', link: '<https://invalid.example/>; rel="next"' }
	});
	const { adapter, request } = fixture([
		page,
		Response.json([]),
		Response.json([]),
		Response.json([]),
		new Response(null, { status: 304 }),
		Response.json([comment(2)]),
		Response.json([]),
		Response.json([])
	]);
	const first = await adapter.poll([watch]);
	const next = await adapter.poll([{ ...watch, cursor: first.cursors.watch }]);
	expect(next.events.map((m) => m.event.externalEventId)).toEqual(['issuecomment-2']);
	expect(request.mock.calls[5][0]).toBe(
		'https://api.github.com/repos/org/project/issues/42/comments?per_page=100&page=2'
	);
});

it('checks for a new page after an exactly full page, even without a next link', async () => {
	const full = Array.from({ length: 100 }, (_, i) => comment(i + 1));
	const { adapter } = fixture([full, [comment(101)], [], []].map((rows) => Response.json(rows)));
	const result = await adapter.poll([watch]);
	expect(result.events).toHaveLength(101);
	expect(result.events[100].event.externalEventId).toBe('issuecomment-101');
});
