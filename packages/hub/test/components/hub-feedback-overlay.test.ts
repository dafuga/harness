import { expect, test } from 'vitest';
import {
	buildFeedbackRequest,
	hubFeedbackVisible
} from '../../src/components/projects-sessions/hubFeedbackState';
import { POST } from '../../src/routes/api/feedback/+server';

test('hubFeedbackVisible enables feedback only on signed-in app routes', () => {
	expect(hubFeedbackVisible('/', true)).toBe(true);
	expect(hubFeedbackVisible('/tasks', true)).toBe(true);
	expect(hubFeedbackVisible('/explore', true)).toBe(true);
	expect(hubFeedbackVisible('/projects/[id]', true)).toBe(true);
	expect(hubFeedbackVisible('/', false)).toBe(false);
	expect(hubFeedbackVisible('/(public-site)', true)).toBe(false);
	expect(hubFeedbackVisible('/native', true)).toBe(false);
	expect(hubFeedbackVisible('/invite', true)).toBe(false);
	expect(hubFeedbackVisible(null, true)).toBe(false);
});

test('buildFeedbackRequest creates POST payload for /api/feedback', () => {
	const req = buildFeedbackRequest({
		note: 'Button overlaps on 390px phone',
		category: 'design',
		route: '/explore',
		viewportWidth: 390,
		theme: 'dark'
	});
	expect(req.url).toBe('/api/feedback');
	expect(req.method).toBe('POST');
	expect(JSON.parse(req.body)).toMatchObject({
		note: 'Button overlaps on 390px phone',
		category: 'design',
		route: '/explore',
		id: expect.any(String)
	});
});

test('POST /api/feedback never acknowledges an unconfigured write', async () => {
	const badNote = await POST({
		request: new Request('http://localhost/api/feedback', {
			method: 'POST',
			body: JSON.stringify({ note: '   ', category: 'bug', route: '/tasks' })
		})
	} as never);
	expect(badNote.status).toBe(400);

	const badCategory = await POST({
		request: new Request('http://localhost/api/feedback', {
			method: 'POST',
			body: JSON.stringify({ note: 'Something broke', category: 'other', route: '/tasks' })
		})
	} as never);
	expect(badCategory.status).toBe(400);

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
	expect(ok.ok).toBe(false);
});

test('feedback cannot submit without a writer', async () => {
	const { render } = await import('svelte/server');
	const { default: FeedbackDialog } =
		await import('../../src/built/components/feedback/FeedbackDialog.svelte');
	const { body } = render(FeedbackDialog, { props: {} });
	expect(body).toMatch(/type="submit"[^>]*disabled/);
});

test('Settings offers a single action with a clear destination for feedback', async () => {
	const { render } = await import('svelte/server');
	const { default: FeedbackButton } =
		await import('../../src/components/projects-sessions/FeedbackButton.svelte');
	const { body } = render(FeedbackButton, { props: {} });
	expect(body).toContain('Your agent saves it as a task.');
	expect(body.match(/Send feedback/g)).toHaveLength(1);
	expect(body).not.toContain('role="dialog"');
});
