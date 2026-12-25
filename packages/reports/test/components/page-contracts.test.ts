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
// 610yrm: app factories a page does not import moved to shared views or were dropped.
// Pin section boundaries, order and identity. Counts alone miss one-for-one swaps.
test('approved page panels resolve every part in the right section and order', () => {
	const expected = {
		home: '6b01103b863850d245e6470876ea91b7b0a055ba4c1a78da58aa5773f8041fab',
		tasks: '7c7814928c7a6b0c4859617597e9b9feac2faa7295729101e11db3c0f73deafd',
		reminders: 'd49e0e23b899dd5d1b38399fe528f58c2b99dbc3a72a807ca927f5d5550392ad',
		agents: '43afc7cc9503b75e61cceaf2b112548d158568aa69eeac8e144f1094d8441065',
		computers: '7b8c2bb6660d8649494a41c6a338873f0a8be43b04916b2fa5770cad3da512ac',
		projects: '9190afac6983ace28136d88286598b26389e21f50fdd578819b7808198d5ea90',
		platforms: '84df8401b79e310d08a5760654b768cae01bfe8468e57af4b37d33dbe9238223',
		plans: '509b695e05128f1ca369d2ea30cdd75acdfa9111cbb523ac58ed9fe5a3939d70',
		prototype: 'a2f0cc65e604f073db1df6739b6ce8802bdf007d8391b88016ae0ee70a3d01c6',
		app: '491a2893689c7e15e19ff19e13ded309517722acc4698afdb838362d6d3854ea',
		vault: '7b9edc1f55dbdeb2b8f1ebef09a379edebb5f59653f4e32bbcd86ae99d9ec330',
		settings: 'd236efbaa99aced699a507492e58eea2c648ae228417c196a78eefd77e82e63d',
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
	expect(home.map((group) => group.count)).toEqual([7, 19, 28]);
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
