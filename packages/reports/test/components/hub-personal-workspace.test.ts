import * as chat from '../../src/components/projects-sessions/hub-home/hubHomeChatContext.svelte';
import { describe, expect, test, vi } from 'vitest';
import { render } from 'svelte/server';
import { createRawSnippet } from 'svelte';
import {
	buildAgentDetail,
	buildDashboardTiles,
	buildGlobalAlerts,
	buildReplyPairs,
	mergedAgentSummaries,
	mergedCalendarEntries
} from '../../src/components/projects-sessions/hub-home/hubPersonalWorkspace';
import { homePageData } from '../../src/components/projects-sessions/hub-home/homePageData';
import HubPersonalWorkspace from '../../src/components/projects-sessions/hub-home/HubPersonalWorkspace.svelte';
import {
	personal,
	view,
	sharedProps,
	native,
	openOwnerChat
} from './hub-personal-workspace.fixture';
function renderHome(accountName?: string) {
	return render(HubPersonalWorkspace, { props: { ...sharedProps, accountName } });
}
test('Quota distinguishes disconnected subscriptions from loading or connected empty readings', () => {
	const guidance = 'Connect subscriptions in the Harness Mac app.';
	function meter(quota: [] | null, quotaConnected: boolean) {
		return render(HubPersonalWorkspace, {
			props: { ...sharedProps, view: { ...view, quota, quotaConnected } }
		}).body;
	}
	expect(meter(null, false)).not.toContain(guidance);
	expect(meter([], true)).toContain('No subscription readings available.');
	expect(meter([], true)).not.toContain(guidance);
	expect(meter([], false)).toContain(guidance);
});

describe('hubPersonalWorkspace projection and assembly', () => {
	test('alerts always count both work and personal, and tiles split work and personal counts', () => {
		const alerts = buildGlobalAlerts(view, personal);
		expect(alerts.needsYou).toBe(2);
		expect(alerts.remindersDue).toBe(1);
		const tiles = buildDashboardTiles(view, personal);
		const needs = tiles.find((t) => t.id === 'needs-you');
		expect(needs).toMatchObject({ work: 1, personal: 1 });
	});

	test('merges work and personal agents, agent detail, calendar entries, and reply pairs', () => {
		const agents = mergedAgentSummaries(view, personal);
		expect(agents.map((a) => a.id)).toEqual(['atlas', 'dad', 'family']);
		expect(agents.find((a) => a.id === 'dad')?.status.label).toBe('Your move');
		const detail = buildAgentDetail('dad', view, personal);
		expect(detail?.tools.length).toBe(3);
		expect(detail?.channels[0]?.title).toBe('Family chess');
		const at = new Date(view.now).toISOString();
		const row = { title: 'Review', at, updatedAt: at, repeats: null };
		const live = {
			...view,
			reminders: [
				{ ...row, itemId: 'legacy' },
				{ ...row, itemId: 'private', group: 'personal' as const },
				{ ...row, itemId: 'team', group: 'work' as const, project: 'Atlas' }
			]
		};
		const stored = {
			...personal,
			reminders: [
				...personal.reminders,
				{ id: 'next', title: 'Review', scope: 'work' as const, dueAt: '2026-12-02T09:00:00Z' }
			]
		};
		const work = homePageData(live, stored, 'work');
		expect(work.entries.map((entry) => entry.id)).toEqual(['live-team', 'next']);
		expect(work).toMatchObject({ reminderCount: 2, due: 1 });
		const privateHome = homePageData(live, stored, 'personal');
		expect(privateHome).toMatchObject({ reminderCount: 3, due: 3 });
		expect(privateHome.entries).toContainEqual(
			expect.objectContaining({ id: 'live-legacy', area: 'personal', context: 'Personal' })
		);
		expect(homePageData(live, stored, 'both')).toMatchObject({ reminderCount: 5, due: 4 });
		expect(buildGlobalAlerts(live, stored).remindersDue).toBe(4);
		expect(mergedCalendarEntries(live, stored)).toHaveLength(6);
		expect(buildReplyPairs(personal)).toHaveLength(1);
	});

	test('renders HubPersonalWorkspace with MOCK badge, no Home scope switch or Personal nav, and reply card', () => {
		const { body } = renderHome();
		expect(body).toContain('MOCK');
		expect(body).not.toContain('Show work, personal or both');
		expect(body).toContain('Reply to Camille about the January visit');
		expect(body).not.toMatch(/data-page="personal"/);
	});
});

describe('HubPersonalWorkspace page overrides', () => {
	test('a page override replaces that page body, gets the scope and keeps the shell', () => {
		const props = { ...sharedProps, initialPage: 'reminders' as const };
		const built = createRawSnippet((context: () => { scope: string }) => ({
			render: () => `<p>built reminders ${context().scope}</p>`
		}));
		const old = render(HubPersonalWorkspace, { props }).body;
		expect(old).toContain('data-harness-component="calendar-page"');
		const { body } = render(HubPersonalWorkspace, {
			props: { ...props, pageOverrides: { reminders: built } }
		});
		expect(body).toContain(`built reminders ${personal.scope}`);
		expect(body).not.toContain('data-harness-component="calendar-page"');
		expect(body).toContain('Show work, personal or both');
		const embedded = render(HubPersonalWorkspace, {
			props: { ...props, pageHeaders: ['reminders'], pageOverrides: { reminders: built } }
		}).body;
		expect(embedded).not.toContain('Show work, personal or both');
		expect(embedded).not.toContain('data-harness-component="page-header"');
		expect(embedded).toContain('Notifications, ');
	});
});

test('Home shows four destination tiles and live scoped sections without sample data', () => {
	const { body } = renderHome();

	for (const id of ['tasks', 'reminders', 'agents', 'vault'])
		expect(body).toContain('data-home-tile="' + id + '"');
	for (const label of [
		'Needs you',
		'Open the board',
		'Running now',
		'Next reminders',
		'Renew parking permit',
		'Approve release'
	])
		expect(body).toContain(label);
	expect(body).not.toContain('Car service');
	expect(body).toContain('data-task-id="item-1"');
	expect(body).toMatch(/data-harness-component="list-row"[\s\S]*data-action="buttonTapped"/);
	expect(body).toContain('Unavailable');
});

test.each([
	[true, undefined, '—'],
	[true, 0, '0'],
	[true, 3, '3'],
	[false, 3, '—'],
	[false, 0, '—'],
	[true, -1, '—'],
	[true, 1.5, '—'],
	[true, Number.MAX_SAFE_INTEGER + 1, '—']
] as const)(
	'Home Vault count for owner=%s and provider=%s is %s',
	(owner, vaultPending, expected) => {
		const { body } = render(HubPersonalWorkspace, {
			props: {
				...sharedProps,
				view: { ...view, owner },
				accountId: 'fixture',
				onOpenVault: () => {},
				vaultPending
			}
		});
		const html = body.replace(/<!--.*?-->/g, '');
		const tile = html.match(/data-home-tile="vault"[^>]*>(.*?)<\/button>/s)?.[1];
		expect(
			tile
				?.replace(/<[^>]+>/g, '')
				.replace(/\s+/g, ' ')
				.trim()
		).toBe('Vault ' + expected + (expected === '—' ? ' Unavailable' : ' waiting for approval'));
		const navigation = html.match(/data-action="vault"[^>]*>(.*?)<\/button>/s)?.[1];
		expect(navigation).toContain('Vault');
		expect(navigation?.includes('hs-badge')).toBe(expected === '3');
	}
);

test('Home greets the active account and exposes its profile without assuming an owner', () => {
	const named = renderHome('Jo Rivera').body.replace(/<!--.*?-->/g, '');
	for (const label of [', Jo', 'Jo Rivera, profile', '>JR<']) expect(named).toContain(label);
	expect(renderHome().body).not.toContain('Jo Rivera');
});

test('restores account-specific scope in the shared page even when the live snapshot says both', () => {
	vi.stubGlobal('localStorage', {
		getItem: (key: string) => (key === 'harness.hub.scope.alice' ? 'personal' : null)
	});
	try {
		const reminders = createRawSnippet((context: () => { scope: string }) => ({
			render: () => `<p>scope ${context().scope}</p>`
		}));
		const page = (accountId: string) =>
			render(HubPersonalWorkspace, {
				props: {
					...sharedProps,
					personal: { ...personal, mock: false },
					accountId,
					initialPage: 'reminders',
					pageOverrides: { reminders }
				}
			}).body;
		expect(page('alice')).toContain('scope personal');
		expect(page('bob')).toContain('scope both');
	} finally {
		vi.unstubAllGlobals();
	}
});

test.each([
	['native Home', 'home', native, false],
	['web Tasks override', 'tasks', undefined, true],
	['native Tasks override', 'tasks', native, true],
	['original Tasks board', 'tasks', undefined, false],
	['native Tasks board', 'tasks', native, false]
] as const)('shows one owner draft dialog on %s', (_, initialPage, device, override) => {
	const context = vi.spyOn(chat, 'homeCosChat').mockReturnValue(openOwnerChat());
	try {
		const tasks = createRawSnippet(() => ({ render: () => '<p>Custom tasks</p>' }));
		const { body } = render(HubPersonalWorkspace, {
			props: {
				...sharedProps,
				personal: null,
				view: { ...view, native: device },
				initialPage,
				pageOverrides: override ? { tasks } : undefined
			}
		});
		const dialogs = body.match(/<dialog\b[\s\S]*?<\/dialog>/g) ?? [];
		const owner = dialogs.filter((dialog) => dialog.includes('owner@example.test'));
		expect(owner).toHaveLength(1);
		expect(owner[0]).toContain('Chief of Staff');
		expect(owner[0]).toContain('review@example.test');
		expect(owner[0]).toContain('Review the revised agenda');
	} finally {
		context.mockRestore();
	}
});

test('Vault renders in the workspace with its own current navigation and one disclosure', () => {
	const { body } = render(HubPersonalWorkspace, {
		props: { ...sharedProps, initialPage: 'vault', vaultPending: 2 }
	});
	expect(body.includes('2 requests waiting for review.')).toBe(true);
	expect(body).toMatch(/data-action="vault"[^>]+aria-current="page"/);
	expect(body.match(/How this page is made/g)).toHaveLength(1);
	expect(body).not.toContain('role="dialog"');
});
