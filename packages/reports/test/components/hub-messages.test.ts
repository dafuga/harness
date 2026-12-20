import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import CommentList from '../../src/components/projects-sessions/hub-home/CommentList.svelte';
import NotificationList from '../../src/components/projects-sessions/hub-home/NotificationList.svelte';
import {
	formatMissingSources,
	summarizeNotifications
} from '../../src/lib/projects-sessions/hub-home/NotificationsFactory';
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

function makeReview(messages: Review['messages'], comment?: Review['comment']): Review {
	return { images: [], consumers: [], image: async () => '', comment, messages };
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

test('groups replies under their thread with thread numbers and safe links', () => {
	const review = makeReview(
		[
			{ id: 'm1', threadId: 't1', authorName: 'Ana', text: 'Check https://example.com/spec' },
			{ id: 'm2', threadId: 't1', authorName: '   ', text: 'Updated spacing.' },
			{ id: 'm3', threadId: 't1', authorName: 'Bo', text: 'Looks better now.' },
			{ id: 'm4', threadId: 't2', authorName: 'Cy', text: 'Second topic.' }
		],
		async () => 'shared'
	);
	const html = render(CommentList, {
		props: { review, draft: '', replying: 't2', sending: false, send: async () => {} }
	}).body;
	expect(html.match(/<article[^>]*data-thread-id="/g)).toHaveLength(2);
	expect(html).toContain('aria-label="Comment 1"');
	expect(html).toContain('aria-label="Comment 2"');
	expect(html).toContain('2 replies');
	expect(html).toContain('aria-label="Replies to comment 1"');
	expect(html).toContain('Contributor');
	expect(html).toContain('href="https://example.com/spec"');
	expect(html).toContain('rel="noopener noreferrer"');
	expect(html).toContain('Replying to comment 2');
});

test('shows Resolve only when commenting and resolving are both allowed', () => {
	const messages = [{ id: 'm1', threadId: 't1', text: 'Tighten margin' }];
	const viewer = render(CommentList, {
		props: {
			review: makeReview(messages),
			draft: '',
			sending: false,
			send: async () => {},
			resolve: async () => {}
		}
	}).body;
	expect(viewer).not.toContain('<button');

	const noHandler = render(CommentList, {
		props: {
			review: makeReview(messages, async () => 'shared'),
			draft: '',
			sending: false,
			send: async () => {}
		}
	}).body;
	expect(noHandler).toContain('Reply');
	expect(noHandler).not.toContain('Resolve');

	const denied = render(CommentList, {
		props: {
			review: makeReview(messages, async () => 'shared'),
			draft: '',
			sending: false,
			send: async () => {},
			resolve: async () => {},
			canResolve: false
		}
	}).body;
	expect(denied).toContain('Reply');
	expect(denied).not.toContain('Resolve');

	const allowed = render(CommentList, {
		props: {
			review: makeReview(messages, async () => 'shared'),
			draft: '',
			sending: false,
			send: async () => {},
			resolve: async () => {}
		}
	}).body;
	expect(allowed).toContain('Reply');
	expect(allowed).toContain('Resolve');
});

test('marks resolved threads without actions while keeping active threads writable', () => {
	const review = makeReview(
		[
			{ id: 'm1', threadId: 't1', text: 'Done item' },
			{ id: 'm2', threadId: 't2', text: 'Open item' }
		],
		async () => 'shared'
	);
	const html = render(CommentList, {
		props: {
			review,
			draft: '',
			sending: false,
			send: async () => {},
			resolve: async () => {},
			resolvedThreadIds: ['t1']
		}
	}).body;
	const [resolvedPart, activePart] = html.split('data-thread-id="t2"');
	expect(resolvedPart).toContain('data-resolved="true"');
	expect(resolvedPart).toContain('Resolved');
	expect(resolvedPart).not.toContain('<button');
	expect(activePart).toContain('Reply');
	expect(activePart).toContain('Resolve');
	expect(activePart).toContain('Send comment');
});

test('renders empty message and missing-target reply banner cleanly', () => {
	const html = render(CommentList, {
		props: {
			review: makeReview([], async () => 'shared'),
			draft: '',
			replying: 'stale-thread',
			sending: false,
			send: async () => {}
		}
	}).body;
	expect(html).toContain('No comments yet.');
	expect(html).toContain('Replying to selected thread');
	expect(html).toContain('Cancel reply');
	expect(html).toContain('Send reply');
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

test('NotificationsFactory puts Vault first, then tasks, reminders and computers', () => {
	const alerts = { overloaded: 1, needsYou: 3, remindersDue: 1, vaultPending: 4 };
	const summary = summarizeNotifications(alerts);
	expect(summary.unavailable).toBe(false);
	expect(summary.missing).toEqual([]);
	expect(summary.count).toBe(9);
	expect(summary.groups.map((g) => g.id)).toEqual(['vault', 'tasks', 'reminders', 'machines']);
	const html = render(NotificationList, {
		props: { alerts, go: () => {}, onOpenVault: () => {} }
	}).body.replace(/<!--.*?-->/g, '');
	const positions = [
		html.indexOf('4 waiting in Vault'),
		html.indexOf('3 need you'),
		html.indexOf('1 reminder due'),
		html.indexOf('Laptop overloaded 1')
	];
	expect(positions.every((p) => p >= 0)).toBe(true);
	expect(positions).toEqual([...positions].sort((a, b) => a - b));
});

test('missing or invalid notification sources show remaining alerts and unavailable state', () => {
	const partial = summarizeNotifications(
		{ overloaded: 0, needsYou: 2, remindersDue: Number.NaN, vaultPending: 5 },
		{ missingSources: ['vault'] }
	);
	expect(partial.count).toBe(2);
	expect(partial.missing).toEqual(['vault', 'reminders']);
	expect(partial.groups.map((g) => g.id)).toEqual(['tasks']);
	expect(formatMissingSources(partial.missing)).toBe('Unavailable: Vault, Reminders.');

	const partialHtml = render(NotificationList, {
		props: {
			alerts: { overloaded: 0, needsYou: 2, remindersDue: Number.NaN, vaultPending: 5 },
			missingSources: ['vault'],
			go: () => {},
			onOpenVault: () => {}
		}
	}).body.replace(/<!--.*?-->/g, '');
	expect(partialHtml).toContain('2 need you');
	expect(partialHtml).toContain('Unavailable: Vault, Reminders.');
	expect(partialHtml).not.toContain('waiting in Vault');
	expect(partialHtml).not.toContain('No new notifications');

	const onlyMissing = render(NotificationList, {
		props: {
			alerts: { overloaded: 0, needsYou: 0, remindersDue: 0 },
			missingSources: ['tasks'],
			go: () => {}
		}
	}).body.replace(/<!--.*?-->/g, '');
	expect(onlyMissing).toContain('Unavailable: Tasks.');
	expect(onlyMissing).not.toContain('No new notifications');

	const unavailable = render(NotificationList, {
		props: { alerts: null, go: () => {} }
	}).body.replace(/<!--.*?-->/g, '');
	expect(unavailable).toContain('Notifications unavailable.');
	expect(unavailable).not.toContain('No new notifications');
});
