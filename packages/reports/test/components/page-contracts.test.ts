import { createHash } from 'node:crypto';
import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import PartCard from '../../src/components/projects-sessions/hub-home/PartCard.svelte';
import { pageParts, publishedGroups } from '../../src/lib/projects-sessions/hub-home/pageContracts';

test('every named contract resolves once on its page, including the Home server', () => {
	const ids = new Set<string>();
	for (const route of [
		'home',
		'tasks',
		'reminders',
		'agents',
		'projects',
		'platforms',
		'plans',
		'prototype',
		'app',
		'computers',
		'vault',
		'settings',
		'signin'
	]) {
		const groups = pageParts(route);
		expect(groups).toHaveLength(3);
		const parts = groups.flatMap((g) => g.sections.flatMap((s) => s.parts));
		expect(new Set(parts.map((part) => part.id)).size).toBe(parts.length);
		for (const part of parts) {
			expect(part.description).toBeTruthy();
			expect(part.name).toBeTruthy();
			ids.add(part.id);
		}
	}
	expect(ids.has('HomeServerFactory')).toBe(true);
	expect(ids.has('GatewayServerFactory')).toBe(true);
	expect(ids.has('TaskCard')).toBe(true);
	expect(pageParts('unknown')).toEqual([]);
});

test('published page links separate app, server and component groups without guessing projects', () => {
	const card = (id: string, catalog: boolean) =>
		render(PartCard, {
			props: {
				part: { id, title: id, category: 'Pages', summary: '', status: 'Live' },
				browse: catalog ? () => {} : undefined
			}
		}).body;
	const html = card('HomePage', true);
	for (const id of [
		'HomePage',
		'TasksPage',
		'SchedulesPage',
		'AgentsPage',
		'ComputersPage',
		'ProjectsPage',
		'PlansPage',
		'SettingsPage',
		'VaultPage',
		'PlatformsPage',
		'PrototypePage',
		'SignInPage',
		'AppPage'
	]) {
		const groups = publishedGroups(id);
		expect(groups[0]?.title, id).toBe('Layout');
		expect(
			groups[0]?.parts.map((p) => p.id),
			id
		).toEqual(['AppShell']);
		expect(
			groups.flatMap((g) => g.parts).filter((p) => p.id === 'AppShell'),
			id
		).toHaveLength(1);
	}
	expect(html.indexOf('Layout (AppShell)')).toBeLessThan(html.indexOf('App factories'));

	for (const group of publishedGroups('HomePage')) {
		expect(html).toContain(group.title);
		expect(html).toContain('See all ' + group.count);
	}
	expect(card('SchedulesPage', true)).toContain('Components');
	expect(card('SignInPage', true)).toContain('Components');
	expect(card('OtherPage', true)).not.toContain('App factories');
	expect(card('HomePage', false)).not.toContain('App factories');
});

// Version 1797787060-1198 plus Daniel’s static ImageCard substitution and removal of FeedbackButton.
// SchedulesCalendar and SchedulesJobs (wtdfy2) join the reminders components.
// 2dc1pv: HomeServerFactory (#2977) joins Home's server parts; PrototypesFactory (#2972) joins Projects.
// Pin section boundaries, order and identity. Counts alone miss one-for-one swaps.
test('approved page panels resolve every part in the right section and order', () => {
	const expected = {
		home: 'fca6e0b4ca086540eab9e23969aedb1bb1fcb9eb04e31fa8d13ebe5431347aa1',
		tasks: '81f31983b7b8b84bdeb75915fb34e91c8c74df40eaedb9b9b2e7078eca09bb5d',
		reminders: '6f5aa0269093092634d6e064280a2aeb433bb2c14b69d576d68156dff6fea395',
		agents: '098cd4cc542cdcd0809430681bf3fc11d5c4919bf5a21ab8b8c78235de706c27',
		computers: '88269d031fdb96bdd7f52c08c4c884e81c24f13c676c4592865a4c14c0e83617',
		projects: 'afd03930ac7d3cf2090e0cb16cdb1aa4425760a3c4661734054aa20f7bf96ed7',
		platforms: '5d37e2ea8cbad2f896183cfeaccd6171dc80783d7c2d4dbf6447d667e3c2695b',
		plans: 'fb544ac794754d628fa11233709f85f3b340a7f552c93bbf210a9476632dfb3d',
		prototype: '85e97e0627548bbc79a660e6a58ddc81ceb867568a4ccfe95732b30301dcc578',
		app: '124d53568b628a647067b72d8b3b850df6dea3644ab5ac19206ba088fc337513',
		vault: '7b9edc1f55dbdeb2b8f1ebef09a379edebb5f59653f4e32bbcd86ae99d9ec330',
		settings: '37c966c077c6c4dfd36b8bf8fb0d3e353674e90d48cad3ea7c5abe925706a711',
		signin: '6cc95e461818badfdb98374ff67da69bd6a4eb05b5f80152de9495229fbab8a9'
	};
	for (const [route, expectedHash] of Object.entries(expected)) {
		const groups = pageParts(route).map((group) =>
			group.sections.map((section) => section.parts.map((part) => part.id))
		);
		expect(createHash('sha256').update(JSON.stringify(groups)).digest('hex'), route).toBe(
			expectedHash
		);
	}
	const home = pageParts('home');
	expect(home.map((group) => group.count)).toEqual([11, 19, 28]);
	const parts = home.flatMap((g) => g.sections.flatMap((s) => s.parts.map((p) => p.id)));
	expect(parts).toContain('ImageCard');
	expect(parts).not.toContain('ChessBoard');
});

test('AppShell owns one account frame and exposes only content when signed out', async () => {
	const { default: AppShell } =
		await import('../../src/components/projects-sessions/hub-home/AppShell.svelte');
	const { createRawSnippet } = await import('svelte');
	const props = {
		activePage: 'tasks' as const,
		scope: 'both' as const,
		alerts: { needsYou: 0, overloaded: 0, remindersDue: 0 },
		onNavigate: () => {},
		onScopeChange: () => {},
		account: { name: 'Jo Example', open: () => {}, meter: { quota: null, now: 0 } },
		children: createRawSnippet(() => ({ render: () => '<p>Page content</p>' }))
	};
	for (const publicOnly of [false, true]) {
		const html = render(AppShell, { props: { ...props, publicOnly } }).body;
		expect(html.match(/data-layout="AppShell"/g)).toHaveLength(1);
		expect(html.match(/Page content/g)).toHaveLength(1);
		for (const control of [
			'Jo Example, profile',
			'hs-tabbar',
			'hs-sidebar',
			'Search everything',
			'Notifications, '
		]) {
			expect(html.includes(control), control).toBe(!publicOnly);
		}
	}
});
