import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import CommentList from '../../src/components/projects-sessions/hub-home/CommentList.svelte';
import NotificationList from '../../src/components/projects-sessions/hub-home/NotificationList.svelte';
import {
	formatMissingSources,
	summarizeNotifications
} from '../../src/lib/projects-sessions/hub-home/NotificationsFactory';
import type { Review } from '../../src/lib/projects-sessions/hub-home/prototypeReview.types';

function comments(comment?: Review['comment'], sending = false) {
	const review: Review = {
		images: [],
		consumers: [],
		image: async () => '',
		comment,
		messages: [{ id: 'm', threadId: 'discussion', text: '<b>Move the title</b>' }]
	};
	return render(CommentList, {
		props: { review, draft: 'Move it', replying: 'discussion', sending, send: async () => {} }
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
