import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { expect, test, vi } from 'vitest';

vi.mock('../../src/components/projects-sessions/hub-home/ProjectsPage.svelte', () => ({
	default: (
		renderer: { push: (html: string) => void },
		props: { prototypeLivePages?: Partial<Record<string, (r: unknown) => void>> }
	) => {
		const pages = props?.prototypeLivePages ?? {};
		const keys = Object.keys(pages).sort();
		renderer.push(`<output data-live-pages="${keys.join(',')}"></output>`);
		for (const key of keys) {
			renderer.push(`<div data-live-preview="${key}">`);
			pages[key]?.(renderer);
			renderer.push('</div>');
		}
	}
}));

import HubPersonalWorkspace from '../../src/components/projects-sessions/hub-home/HubPersonalWorkspace.svelte';
import PrototypePage, {
	prototypeCanvasVisible
} from '../../src/components/projects-sessions/hub-home/PrototypePage.svelte';
import {
	hubPageIdFor,
	hubPageOptions
} from '../../src/lib/projects-sessions/hub-home/pageContracts';
import { sharedProps } from './hub-personal-workspace.fixture';

const selection = {
	part: 'hub.home',
	projectId: '00000000-1111-4111-8111-000000000000',
	commit: 'a'.repeat(40),
	branch: 'main',
	version: 'v001'
};

test('hub page resolution maps part names and page names to shell pages only', () => {
	expect(hubPageOptions.map((option) => option.id)).toEqual([
		'home',
		'tasks',
		'projects',
		'agents',
		'computers',
		'reminders',
		'plans',
		'vault',
		'settings'
	]);
	for (const [input, expected] of [
		['hub.home', 'home'],
		['HubHomePage', 'home'],
		['Home', 'home'],
		['hub.tasks', 'tasks'],
		['scheduled', 'reminders'],
		['Schedules', 'reminders'],
		['HubVaultPage', 'vault']
	] as const)
		expect(hubPageIdFor(input), input).toBe(expected);
	for (const input of ['hub.home.tiles', 'HubHomeDashboard', 'hub.prototype', 'SignInPage', ''])
		expect(hubPageIdFor(input), input).toBeUndefined();
});

test('only the initial Hub page (or compare) shows the saved canvas; other pages say no live render', () => {
	expect(prototypeCanvasVisible(true, false, 'home', 'home')).toBe(true);
	expect(prototypeCanvasVisible(true, false, 'tasks', 'home')).toBe(false);
	expect(prototypeCanvasVisible(true, false, 'computers', 'home')).toBe(false);
	expect(prototypeCanvasVisible(true, true, 'tasks', 'home')).toBe(true);
	expect(prototypeCanvasVisible(false, false, 'hub.home.tiles', undefined)).toBe(true);
	expect(prototypeCanvasVisible(true, false, undefined, 'home')).toBe(true);
});

test('a generic part keeps its part-name title and gets no Hub page switcher', () => {
	const generic = { ...selection, part: 'hub.home.tiles' };
	const html = render(PrototypePage, {
		props: { selection: generic, read: vi.fn(), close: vi.fn() }
	}).body;
	expect(html).toContain('hub.home.tiles');
	expect(html).not.toContain('aria-label="Hub page"');
	expect(html).not.toContain('Every Hub page from one set of parts');
});

test('HubPersonalWorkspace passes live snippets for every Hub page into ProjectsPage', () => {
	const computers = createRawSnippet(() => ({ render: () => '<p>Live computers override</p>' }));
	const withOverrides = render(HubPersonalWorkspace, {
		props: { ...sharedProps, initialPage: 'projects', pageOverrides: { computers } }
	}).body;
	expect(withOverrides).toContain(
		`data-live-pages="${hubPageOptions
			.map((o) => o.id)
			.sort()
			.join(',')}"`
	);
	expect(withOverrides).toContain('<p>Live computers override</p>');
	expect(withOverrides).toContain('data-home-tile="tasks"');
	expect(withOverrides).toContain('data-harness-component="personal-board-view"');
	expect(withOverrides).toContain('data-harness-component="personal-agents-view"');
	expect(withOverrides).toContain('data-harness-component="calendar-page"');
	expect(withOverrides).toContain('data-harness-component="plans-page"');
	expect(withOverrides).toContain('data-harness-component="vault-page"');
	expect(withOverrides).toContain('data-harness-component="settings-page"');
	// Preview of projects renders without recursive livePages wiring.
	const projectsPreview = /<div data-live-preview="projects">([\s\S]*?)<\/div>/.exec(
		withOverrides
	)?.[1];
	expect(projectsPreview).toContain('data-live-pages=""');

	const withoutOverrides = render(HubPersonalWorkspace, {
		props: { ...sharedProps, initialPage: 'projects' }
	}).body;
	expect(withoutOverrides).toContain(
		`data-live-pages="${hubPageOptions
			.map((o) => o.id)
			.filter((id) => id !== 'computers')
			.sort()
			.join(',')}"`
	);
});

test('HubPersonalWorkspace live page snippets honor pageOverrides for built pages', () => {
	const marker = (label: string) =>
		createRawSnippet((ctx: () => { scope: string }) => ({
			render: () => `<p data-override="${label}">${label}:${ctx().scope}</p>`
		}));
	const out = render(HubPersonalWorkspace, {
		props: {
			...sharedProps,
			initialPage: 'projects',
			pageOverrides: {
				tasks: marker('tasks'),
				reminders: marker('reminders'),
				settings: marker('settings'),
				computers: marker('computers')
			}
		}
	}).body;
	expect(out).toContain(
		`data-live-pages="${hubPageOptions
			.map((o) => o.id)
			.sort()
			.join(',')}"`
	);
	for (const label of ['tasks', 'reminders', 'settings', 'computers']) {
		expect(out).toContain(`<p data-override="${label}">${label}:both</p>`);
	}
});
