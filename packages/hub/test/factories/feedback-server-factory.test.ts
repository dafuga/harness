import { test, expect } from 'vitest';
import { prepareFeedback, feedbackResult } from '../../src/lib/factories/FeedbackServerFactory';
import { feedbackSender } from '../../src/lib/factories/FeedbackFactory';
import { liveTracker } from '../support/liveTracker';
import { createHomeChatWriter } from '../../../desktop/src/lib/development-tooling/desktop-initialization/tracker-overview-publisher/createHomeChatWriter';
const payload = {
	id: crypto.randomUUID(),
	route: '/tasks',
	category: 'bug' as const,
	note: 'Card clipped on phone'
};

test('only a matching stored Tracker task confirms feedback', async () => {
	const tracker = liveTracker();
	try {
		const intent = (await prepareFeedback(payload, 'owner'))!;
		expect(feedbackResult(intent, { id: intent.id, status: 'queued' }).received).toBe(false);
		expect(feedbackResult(intent, { id: 'other', status: 'sent' }).received).toBe(false);
		const receipt = await createHomeChatWriter(tracker.fetcher)(intent);
		expect(receipt.status).toBe('sent');
		expect(tracker.items.getStored(receipt.messageId!)).toMatchObject({
			title: intent.text,
			agent: 'harness'
		});
		expect(feedbackResult(intent, receipt)).toEqual({ status: 201, received: true });
	} finally {
		tracker.close();
	}
});

test('reject private content and bind retries to account, page and text', async () => {
	for (const change of [
		{ route: '/tasks?query=private' },
		{ note: 'password=fixture' },
		{ note: ' ' },
		{ route: '/projects/private' }
	]) {
		expect(await prepareFeedback({ ...payload, ...change }, 'owner')).toBeNull();
	}
	const intent = await prepareFeedback(payload, 'owner');
	expect(await prepareFeedback(payload, 'owner')).toEqual(intent);
	expect((await prepareFeedback(payload, 'other'))?.id).not.toEqual(intent?.id);
	expect((await prepareFeedback({ ...payload, note: 'Edited' }, 'owner'))?.id).not.toEqual(
		intent?.id
	);
});

test('preserve unsent draft key across a failed submission, send only page key and text context', async () => {
	const sent: unknown[] = [];
	const submit = feedbackSender(
		(async (_url, init) => {
			sent.push(JSON.parse(String(init?.body)));
			return Response.json(
				{ received: sent.length === 3 },
				{ status: [503, 202, 201][sent.length - 1] }
			);
		}) as typeof fetch,
		async () => {}
	);
	const draft = {
		...payload,
		route: '/projects/private?x=1',
		theme: 'dark' as const,
		viewportWidth: 390
	};
	await expect(submit(draft)).rejects.toThrow();
	await submit(draft);
	expect(sent).toHaveLength(3);
	expect(sent[0]).toEqual({ ...payload, id: expect.any(String), route: '/projects' });
	expect(sent[2]).toEqual(sent[0]);
});

import { overviewFixture } from '../support/trackerOverviewFixture';
import { homeRequest, sheets, payload as snapshot } from '../support/hubHomeFixture';
import { submitFeedback } from '../../src/lib/factories/serveFeedback';
import { deliverPublishedChat } from '../../../desktop/src/lib/development-tooling/desktop-initialization/tracker-overview-publisher/createHubHomePublisher';
import { serveHubHome } from '../../src/routes/api/hub-home/homePolicy';
import { claimChat } from '../../src/routes/api/hub-home/homeChatStore';

test('owner feedback goes from the Hub queue to Tracker exactly once, even after retry', async () => {
	const { db, close } = await sheets();
	const tracker = liveTracker();
	try {
		const fixture = overviewFixture();
		const deps = { ...fixture.homeDeps(), db };
		const cookie = await fixture.browser();
		const post = (body: unknown, ownerId = deps.ownerId) => {
			const original = homeRequest('POST', { cookie }, '/chat', body);
			const request = new Request(new URL('/api/feedback', original.url), {
				method: 'POST',
				headers: original.headers,
				body: JSON.stringify(body)
			});
			return submitFeedback(request, { ...deps, ownerId });
		};
		expect((await post(payload, 'wrong-owner')).status).toBe(403);
		expect((await post({ ...payload, note: 'password=fixture' })).status).toBe(400);
		expect((await post(payload)).status).toBe(202);
		expect((await post(payload)).status).toBe(202);
		const bearer = await fixture.native();
		const claim = await serveHubHome(homeRequest('PUT', { bearer }, '', snapshot), deps);
		const { messages } = (await claim.json()) as {
			messages: Awaited<ReturnType<typeof claimChat>>;
		};
		expect(messages).toHaveLength(1);
		const receipt = await deliverPublishedChat(messages[0], () => true, tracker.fetcher);
		expect(receipt).toEqual({ id: messages[0].id, status: 'sent' });
		const resultPut = await serveHubHome(homeRequest('PUT', { bearer }, '/chat', receipt), deps);
		expect(resultPut.status).toBe(200);
		const result = await post(payload);
		expect(result.status).toBe(201);
		expect(await result.json()).toEqual({ received: true });
		expect(await claimChat(db, deps.ownerId!, deps.now)).toEqual([]);
		expect(tracker.asked).toEqual(['/items']);
	} finally {
		tracker.close();
		await close();
	}
});

test('confirm long feedback only if the complete original is journaled', async () => {
	const tracker = liveTracker();
	try {
		const intent = (await prepareFeedback(
			{
				...payload,
				note: 'The selected column on the phone view clips the full last line of each card when the text wraps.'
			},
			'owner'
		))!;
		const receipt = await createHomeChatWriter(tracker.fetcher)(intent);
		expect(receipt.status).toBe('sent');
		const partial = async () =>
			Response.json({ id: 'other', title: 'Truncated', agent: 'harness' }, { status: 201 });
		expect((await createHomeChatWriter(partial as typeof fetch)(intent)).status).toBe(
			'unconfirmed'
		);
	} finally {
		tracker.close();
	}
});

test('native feedback reuses the pending draft key and requires the linked Mac receipt', async () => {
	const { nativeFeedbackSender } = await import('../../src/lib/factories/FeedbackFactory');
	const ids: string[] = [];
	const submit = nativeFeedbackSender(
		async (message) => {
			ids.push(message.id);
			return { id: message.id, status: 'queued' };
		},
		async (id) => ({ id: ids.length === 1 ? 'other' : id, status: 'sent', messageId: 'confirmed' }),
		async () => {}
	);
	const draft = { ...payload, theme: 'dark' as const, viewportWidth: 390 };
	await expect(submit(draft)).rejects.toThrow();
	await submit(draft);
	expect(ids).toHaveLength(2);
	expect(ids[0]).toBe(ids[1]);
	await expect(submit({ ...draft, note: '' })).rejects.toThrow();
	expect(ids).toHaveLength(2);
});
