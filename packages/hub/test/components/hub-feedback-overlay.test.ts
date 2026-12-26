import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { submitFeedback } from '../../src/lib/factories/FeedbackServerFactory';
import { POST } from '../../src/routes/api/feedback/+server';
import { homeRequest } from '../support/hubHomeFixture';
import { overviewFixture } from '../support/trackerOverviewFixture';

test.each([
	'../../src/routes/+layout.svelte',
	'../../src/components/projects-sessions/HubHome.svelte',
	'../../../desktop/src/components/projects-sessions/DesktopHome.svelte'
])('no feedback control on %s', (path) => {
	expect(readFileSync(new URL(path, import.meta.url), 'utf8')).not.toMatch(
		/FeedbackButton|FeedbackWidget|HubFeedbackOverlay|Send feedback/i
	);
});

test('POST /api/feedback refuses unauthenticated writes before parsing the body', async () => {
	const badNote = await POST({
		request: new Request('http://localhost/api/feedback', {
			method: 'POST',
			body: JSON.stringify({ note: '   ', category: 'bug', route: '/tasks' })
		})
	} as never);
	expect(badNote.status).toBe(403);

	const badCategory = await POST({
		request: new Request('http://localhost/api/feedback', {
			method: 'POST',
			body: JSON.stringify({ note: 'Something broke', category: 'other', route: '/tasks' })
		})
	} as never);
	expect(badCategory.status).toBe(403);

	const ok = await POST({
		request: new Request('http://localhost/api/feedback', {
			method: 'POST',
			body: JSON.stringify({
				note: 'Clearer spacing on mobile',
				category: 'design',
				route: '/explore'
			})
		})
	} as never);
	expect(ok.status).toBe(403);
	expect(ok.ok).toBe(false);
});

test('a signed-in owner with a bad feedback body still gets 400', async () => {
	const fixture = overviewFixture();
	const deps = fixture.homeDeps();
	const cookie = await fixture.browser();
	const postRaw = (body: string) => {
		const original = homeRequest('POST', { cookie }, '/chat', {});
		const request = new Request(new URL('/api/feedback', original.url), {
			method: 'POST',
			headers: original.headers,
			body
		});
		return submitFeedback(request, deps);
	};
	expect((await postRaw('{not-json')).status).toBe(400);
	expect(
		(
			await postRaw(
				JSON.stringify({ id: crypto.randomUUID(), note: '   ', category: 'bug', route: '/tasks' })
			)
		).status
	).toBe(400);
	expect(
		(
			await postRaw(
				JSON.stringify({
					id: crypto.randomUUID(),
					note: 'Something broke',
					category: 'other',
					route: '/tasks'
				})
			)
		).status
	).toBe(400);
});
