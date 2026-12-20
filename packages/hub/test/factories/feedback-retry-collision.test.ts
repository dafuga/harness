import { test, expect } from 'vitest';
import { prepareFeedback, feedbackResult } from '../../src/lib/factories/FeedbackServerFactory';
import { feedbackSender, nativeFeedbackSender } from '../../src/lib/factories/FeedbackFactory';
import { liveTracker } from '../support/liveTracker';
import { createHomeChatWriter } from '../../../desktop/src/lib/development-tooling/desktop-initialization/tracker-overview-publisher/createHomeChatWriter';

const payload = {
	id: '550e8400-e29b-41d4-a716-446655440000',
	route: '/tasks',
	category: 'bug' as const,
	note: 'Card clipped on phone'
};

test('prepareFeedback normalizes UUID case, line endings, actor and binds category and route', async () => {
	const base = (await prepareFeedback(payload, 'owner'))!;
	expect(await prepareFeedback({ ...payload, id: payload.id.toUpperCase() }, 'owner')).toEqual(
		base
	);
	expect(await prepareFeedback(payload, '   ')).toBeNull();
	expect((await prepareFeedback({ ...payload, category: 'design' }, 'owner'))?.id).not.toBe(
		base.id
	);
	expect((await prepareFeedback({ ...payload, route: '/explore' }, 'owner'))?.id).not.toBe(base.id);
	const lf = await prepareFeedback({ ...payload, note: 'Line one\nLine two' }, 'owner');
	expect(await prepareFeedback({ ...payload, note: 'Line one\r\nLine two' }, 'owner')).toEqual(lf);
	expect(feedbackResult(base, { id: base.id, status: 'sent', messageId: '   ' })).toEqual({
		status: 503,
		received: false
	});
});

test('feedbackSender reuses draft key across canonical route variants, malformed 201 and 202 timeout', async () => {
	const sent: { id: string; route: string }[] = [];
	let waits = 0;
	const submit = feedbackSender(
		(async (_url, init) => {
			sent.push(JSON.parse(String(init?.body)));
			if (sent.length === 1) return new Response('not json', { status: 201 });
			return Response.json({ received: false }, { status: 202 });
		}) as typeof fetch,
		async () => {
			waits++;
		}
	);
	const draft = {
		...payload,
		route: '/projects/alpha?tab=1',
		theme: 'dark' as const,
		viewportWidth: 390
	};
	await expect(submit(draft)).rejects.toThrow('Feedback was not confirmed. Try again.');
	await expect(submit({ ...draft, route: '/projects/beta#top' })).rejects.toThrow(
		'Feedback was not confirmed. Try again.'
	);
	expect(sent).toHaveLength(9);
	expect(waits).toBe(7);
	expect(new Set(sent.map((entry) => entry.id)).size).toBe(1);
	expect(new Set(sent.map((entry) => entry.route))).toEqual(new Set(['/projects']));
});

test('nativeFeedbackSender keeps draft key across route variants, invalid attempts and blank messageId', async () => {
	const ids: string[] = [];
	const replies = [
		{ status: 'sent' as const },
		{ status: 'sent' as const, messageId: '   ' },
		{ status: 'sent' as const, messageId: 'task-123' }
	];
	const submit = nativeFeedbackSender(
		async (message) => {
			ids.push(message.id);
			return { id: message.id, ...replies[ids.length - 1] };
		},
		async (id) => ({ id, status: 'sent', messageId: 'task-123' }),
		async () => {}
	);
	const draft = {
		...payload,
		route: '/projects/alpha?tab=1',
		theme: 'dark' as const,
		viewportWidth: 390
	};
	await expect(submit(draft)).rejects.toThrow('Feedback not confirmed.');
	await expect(submit({ ...draft, note: '' })).rejects.toThrow('Invalid feedback.');
	await expect(submit({ ...draft, route: '/projects/beta#section' })).rejects.toThrow(
		'Feedback not confirmed.'
	);
	await submit({ ...draft, route: '/projects' });
	expect(ids).toHaveLength(3);
	expect(new Set(ids).size).toBe(1);
});

test('distinct long feedback notes avoid false submitted_title collisions in Tracker', async () => {
	const tracker = liveTracker();
	try {
		const prefix = 'Phone layout issue on settings';
		const first = (await prepareFeedback(
			{
				...payload,
				id: crypto.randomUUID(),
				note: `${prefix}\n\nHeader overlaps toolbar on narrow mobile screens.`
			},
			'owner'
		))!;
		const second = (await prepareFeedback(
			{
				...payload,
				id: crypto.randomUUID(),
				note: `${prefix}\n\nFooter clips action buttons on wide tablet screens.`
			},
			'owner'
		))!;
		expect(first.id).not.toBe(second.id);
		const writer = createHomeChatWriter(tracker.fetcher);
		const r1 = await writer(first);
		const r2 = await writer(second);
		expect([r1.status, r2.status]).toEqual(['sent', 'sent']);
		const rows = tracker.items.candidates(Date.UTC(2026, 10, 25, 12));
		const s1 = rows.find((row) => row.id === r1.messageId);
		const s2 = rows.find((row) => row.id === r2.messageId);
		expect([s1?.submitted_title, s2?.submitted_title]).toEqual([first.text, second.text]);
		expect(s1?.submitted_title).not.toBe(s2?.submitted_title);
	} finally {
		tracker.close();
	}
});

test('owner queue deduplicates UUID case and line-ending retries into one Tracker task', async () => {
	const { overviewFixture } = await import('../support/trackerOverviewFixture');
	const { homeRequest, sheets } = await import('../support/hubHomeFixture');
	const { submitFeedback } = await import('../../src/lib/factories/serveFeedback');
	const { claimChat, finishChat } = await import('../../src/routes/api/hub-home/homeChatStore');
	const { db, close } = await sheets();
	const tracker = liveTracker();
	try {
		const fixture = overviewFixture();
		const deps = { ...fixture.homeDeps(), db };
		const cookie = await fixture.browser();
		const post = (body: unknown) => {
			const original = homeRequest('POST', { cookie }, '/chat', body);
			const req = new Request(new URL('/api/feedback', original.url), {
				method: 'POST',
				headers: original.headers,
				body: JSON.stringify(body)
			});
			return submitFeedback(req, deps);
		};
		expect((await post({ ...payload, note: 'Line one\r\nLine two' })).status).toBe(202);
		expect(
			(await post({ ...payload, id: payload.id.toUpperCase(), note: 'Line one\nLine two' })).status
		).toBe(202);
		const messages = await claimChat(db, deps.ownerId!, deps.now);
		expect(messages).toHaveLength(1);
		await finishChat(db, deps.ownerId!, await createHomeChatWriter(tracker.fetcher)(messages[0]));
		const done = await post({ ...payload, note: 'Line one\nLine two' });
		expect(done.status).toBe(201);
		expect(await done.json()).toEqual({ received: true });
		expect(tracker.asked).toEqual(['/items']);
	} finally {
		tracker.close();
		await close();
	}
});
