import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import NotificationList from '../../src/components/projects-sessions/hub-home/NotificationList.svelte';
import {
	formatMissingSources,
	summarizeNotifications
} from '../../src/lib/projects-sessions/hub-home/NotificationsFactory';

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
