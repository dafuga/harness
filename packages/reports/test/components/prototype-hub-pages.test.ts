import { readFileSync } from 'node:fs';
import { render } from 'svelte/server';
import { expect, test, vi } from 'vitest';
import PrototypePage, {
	prototypeCanvasVisible
} from '../../src/components/projects-sessions/hub-home/PrototypePage.svelte';
import {
	hubPageIdFor,
	hubPageOptions
} from '../../src/lib/projects-sessions/hub-home/pageContracts';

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

test('the workspace wires a live snippet for every Hub page into ProjectsPage', () => {
	const source = readFileSync(
		new URL(
			'../../src/components/projects-sessions/hub-home/HubPersonalWorkspace.svelte',
			import.meta.url
		),
		'utf8'
	);
	for (const option of hubPageOptions) {
		expect(source, option.id).toMatch(
			new RegExp(`${option.id}: live${option.id[0].toUpperCase()}${option.id.slice(1)}`)
		);
	}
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
