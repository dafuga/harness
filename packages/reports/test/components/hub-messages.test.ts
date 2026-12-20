import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import CommentList from '../../src/components/projects-sessions/hub-home/CommentList.svelte';
import NotificationList from '../../src/components/projects-sessions/hub-home/NotificationList.svelte';
import type { Review } from '../../src/lib/projects-sessions/hub-home/prototypeReview.types';

function comments(
	comment?: Review['comment'],
	sending = false,
	target?: Review['messages'][number]['target']
) {
	const review: Review = {
		images: [],
		consumers: [],
		image: async () => '',
		comment,
		messages: [{ id: 'm', target, threadId: 'discussion', text: '<b>Move the title</b>' }]
	};
	return render(CommentList, {
		props: {
			review,
			target: target ?? undefined,
			draft: 'Move it',
			replying: 'discussion',
			sending,
			send: async () => {}
		}
	}).body;
}

test('viewers see escaped comments without reply or submit controls', () => {
	const html = comments();
	expect(html).toContain('read-only');
	expect(html).not.toMatch(/<button|<textarea|<b>/);
	expect(html).toContain('Move the title');
});

test('replying selects the discussion and disables input during delivery', () => {
	const html = comments(async () => 'shared');
	expect(html).toContain('Send reply');
	const target = {
		imageSha256: 'd'.repeat(64),
		state: 'Tasks',
		viewport: 'mobile',
		region: { x: 0.25, y: 0.5, width: 0.1, height: 0.1 }
	};
	const selected = comments(async () => 'shared', false, target).replace(/<!--.*?-->/g, '');
	expect(selected).toContain('Reply · Tasks · mobile');
	expect(selected).toContain('25% from left, 50% from top');
	expect(selected).toContain('Comment on selected region');
	expect(comments(undefined, false, target)).toContain('Show Tasks');
	expect(html).toContain('Cancel reply');
	expect(html).toContain('aria-pressed="true"');
	expect(comments(async () => 'shared', true)).toMatch(/<textarea[^>]+disabled/);
});

test('a Vault count remains visible without an available handoff', () => {
	const alerts = { needsYou: 0, remindersDue: 0, overloaded: 0, vaultPending: 2 };
	const props = { alerts, go: () => {} };
	const html = render(NotificationList, { props }).body.replace(/<!--.*?-->/g, '');
	expect(html).toContain('2 waiting in Vault');
	expect(html).not.toMatch(/<button|No new notifications/);
	expect(render(NotificationList, { props: { ...props, onOpenVault: () => {} } }).body).toContain(
		'<button'
	);
});
