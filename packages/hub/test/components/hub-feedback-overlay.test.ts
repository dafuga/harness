import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { POST } from '../../src/routes/api/feedback/+server';

test.each([
	'../../src/routes/+layout.svelte',
	'../../src/components/projects-sessions/HubHome.svelte',
	'../../../desktop/src/components/projects-sessions/DesktopHome.svelte'
])('no feedback control on %s', (path) => {
	expect(readFileSync(new URL(path, import.meta.url), 'utf8')).not.toMatch(
		/FeedbackButton|FeedbackWidget|HubFeedbackOverlay|Send feedback/i
	);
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
