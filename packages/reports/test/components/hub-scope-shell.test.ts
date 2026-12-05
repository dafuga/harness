// @harness-uid u_ghhi57l6t6
import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import HubAreaTag from '../../src/components/projects-sessions/hub-home/HubAreaTag.svelte';
import HubHomeDashboard from '../../src/components/projects-sessions/hub-home/HubHomeDashboard.svelte';
import HubPagesShell from '../../src/components/projects-sessions/hub-home/HubPagesShell.svelte';
import HubScopeSwitch from '../../src/components/projects-sessions/hub-home/HubScopeSwitch.svelte';
import type {
	HubDashboardTile,
	HubGlobalAlerts,
	HubPageId
} from '../../src/components/projects-sessions/hub-home/hubPagesShell.types';
import type { HubScope } from '../../src/lib/projects-sessions/hub-home/hubScope.types';

const strip = (html: string) => html.replace(/<!--.*?-->/g, '');
const text = (html: string) =>
	strip(html)
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();
const words = (value: string) =>
	createRawSnippet(() => ({ render: () => `<span>${value}</span>` }));

const alerts: HubGlobalAlerts = { overloaded: 1, needsYou: 4, remindersDue: 2 };
const tiles: HubDashboardTile[] = [
	{ id: 'needs-you', label: 'Needs you', work: 2, personal: 2 },
	{ id: 'blocked', label: 'Blocked', work: 1, personal: 1 },
	{ id: 'in-progress', label: 'In progress', work: 3, personal: 1 },
	{ id: 'agents', label: 'Agents', work: 4, personal: 4 }
];

function shell(activePage: HubPageId, scope: HubScope = 'both', mockMode = false): string {
	return strip(
		render(HubPagesShell, {
			props: {
				activePage,
				scope,
				alerts,
				mockMode,
				tiles,
				onNavigate: () => {},
				onScopeChange: () => {},
				children: words('Page body'),
				computers: words('Laptop and phone'),
				quota: words('Quota meters')
			} as never
		}).body
	);
}

const sidebar = (html: string) => html.match(/<nav class="hs-sidebar"[\s\S]*?<\/nav>/)?.[0] ?? '';
const tabbar = (html: string) => html.match(/<nav class="hs-tabbar"[\s\S]*?<\/nav>/)?.[0] ?? '';
const buttonFor = (html: string, page: string) =>
	html.match(new RegExp(`<[a-z-]*button[^>]*data-page="${page}"[\\s\\S]*?</[a-z-]*button>`))?.[0] ??
	'';

test('the switch is a labelled group of three segments, and only the selected one is pressed', () => {
	const html = strip(render(HubScopeSwitch, { props: { value: 'both', onChange: () => {} } }).body);
	expect(html).toMatch(/role="group"[^>]*aria-label="Show work, personal or both"/);
	expect(text(html)).toContain('Work Personal Both');
	const pressed = [...html.matchAll(/data-scope="(\w+)"[^>]*aria-pressed="(\w+)"/g)].map((m) => [
		m[1],
		m[2]
	]);
	expect(pressed).toEqual([
		['work', 'false'],
		['personal', 'false'],
		['both', 'true']
	]);
});

test('work and personal segments carry an icon with their word; both does not need one', () => {
	const html = strip(render(HubScopeSwitch, { props: { value: 'work', onChange: () => {} } }).body);
	const workSegment = html.match(
		/<[a-z-]*button[^>]*data-scope="work"[\s\S]*?<\/[a-z-]*button>/
	)?.[0];
	const bothSegment = html.match(
		/<[a-z-]*button[^>]*data-scope="both"[\s\S]*?<\/[a-z-]*button>/
	)?.[0];
	expect(workSegment).toContain('<svg');
	expect(bothSegment).not.toContain('<svg');
});

test('the area tag shows icon and word only in "both", and nothing in work or personal', () => {
	const both = strip(render(HubAreaTag, { props: { area: 'personal', scope: 'both' } }).body);
	expect(text(both)).toBe('Personal');
	expect(both).toContain('<svg');
	expect(
		strip(render(HubAreaTag, { props: { area: 'personal', scope: 'personal' } }).body).trim()
	).toBe('');
	expect(strip(render(HubAreaTag, { props: { area: 'work', scope: 'work' } }).body).trim()).toBe(
		''
	);
});

test('the sidebar and phone navigation show icons with accessible names for the same pages', () => {
	const html = shell('home');
	const pages = {
		home: 'Home',
		tasks: 'Tasks',
		reminders: 'Reminders',
		lists: 'Lists',
		agents: 'Agents',
		projects: 'Projects',
		scheduled: 'Scheduled',
		plans: 'Plans',
		settings: 'Settings'
	};
	for (const navigation of [sidebar(html), tabbar(html)]) {
		for (const [id, label] of Object.entries(pages)) {
			const control = buttonFor(navigation, id);
			expect(control).toContain(`aria-label="${label}"`);
			expect(control).toMatch(/<svg\b[^>]*aria-hidden="true"/);
			expect(text(control)).toMatch(/^\d*$/);
		}
		expect(navigation).not.toContain('data-page="personal"');
	}
	expect(buttonFor(sidebar(html), 'home')).toContain('aria-current="page"');
	const more = tabbar(html).match(/<summary[\s\S]*?<\/summary>/)?.[0] ?? '';
	expect(more).toContain('aria-label="More"');
	expect(more).toMatch(/<svg\b[^>]*aria-hidden="true"/);
	expect(text(more)).toBe('');
});

test('top alerts and the Tasks and Reminders badges count both areas even in Work or Personal', () => {
	for (const scope of ['work', 'personal'] as const) {
		const html = shell('tasks', scope);
		expect(text(html)).toContain('Laptop overloaded 1');
		expect(text(html)).toContain('4 need you');
		expect(text(html)).toContain('2 reminders due');
		expect(text(buttonFor(html, 'tasks'))).toContain('4');
		expect(text(buttonFor(html, 'reminders'))).toContain('2');
	}
});

test('the scope switch is on Home, Tasks, Reminders and Agents, and absent on Projects and Settings', () => {
	const marker = 'aria-label="Show work, personal or both"';
	for (const page of ['home', 'tasks', 'reminders', 'agents'] as const) {
		expect(shell(page)).toContain(marker);
	}
	for (const page of ['projects', 'settings', 'scheduled', 'plans'] as const) {
		expect(shell(page)).not.toContain(marker);
	}
});

test('the MOCK badge shows only in mock mode', () => {
	expect(text(shell('home', 'both', true))).toContain('MOCK');
	expect(text(shell('home', 'both', false))).not.toContain('MOCK');
});

test('Home tiles follow the scope while Computers and Quota stay on screen in every scope', () => {
	const expected: Record<HubScope, string[]> = {
		work: ['2', '1', '3', '4'],
		personal: ['2', '1', '1', '4'],
		both: ['4', '2', '4', '8']
	};
	for (const scope of ['work', 'personal', 'both'] as const) {
		const html = strip(
			render(HubHomeDashboard, {
				props: {
					scope,
					tiles,
					computers: words('Laptop and phone'),
					quota: words('Quota meters')
				} as never
			}).body
		);
		const counts = [...html.matchAll(/hs-tile-count"[^>]*>(\d+)</g)].map((m) => m[1]);
		expect(counts).toEqual(expected[scope]);
		expect(html).toContain('aria-label="Computers"');
		expect(html).toContain('Laptop and phone');
		expect(html).toContain('aria-label="Quota"');
		expect(html).toContain('Quota meters');
	}
});

test('list cards and the Home summary hold no form or inline input', () => {
	for (const page of ['home', 'tasks'] as const) {
		expect(shell(page)).not.toMatch(/<(form|input|textarea|select)\b/);
	}
});

test('the Home page renders the dashboard, and other pages render their own body', () => {
	expect(shell('home')).toContain('hs-dashboard');
	expect(shell('tasks')).not.toContain('hs-dashboard');
	expect(shell('tasks')).toContain('Page body');
});

test('Vault appears in More and sidebar only when onOpenVault is provided, with pending badge', () => {
	const without = shell('home');
	expect(sidebar(without)).not.toContain('data-action="vault"');
	expect(tabbar(without)).not.toContain('data-action="vault"');

	const withVault = strip(
		render(HubPagesShell, {
			props: {
				activePage: 'home',
				scope: 'both',
				alerts: { ...alerts, vaultPending: 2 },
				mockMode: false,
				tiles,
				onNavigate: () => {},
				onScopeChange: () => {},
				onOpenVault: () => {},
				children: words('Page body'),
				computers: words('Laptop and phone'),
				quota: words('Quota meters')
			} as never
		}).body
	);
	const moreMenu =
		tabbar(withVault).match(/<details class="hs-more"[\s\S]*?<\/details>/)?.[0] ?? '';
	const moreSummary = moreMenu.match(/<summary[\s\S]*?<\/summary>/)?.[0] ?? '';
	expect(text(moreSummary)).toBe('2');
	for (const navigation of [sidebar(withVault), moreMenu]) {
		const vault = navigation.match(/<button[^>]*data-action="vault"[\s\S]*?<\/button>/)?.[0] ?? '';
		expect(vault).toContain('aria-label="Vault"');
		expect(vault).toMatch(/<svg\b[^>]*aria-hidden="true"/);
		expect(text(vault)).toBe('2');
	}
});
