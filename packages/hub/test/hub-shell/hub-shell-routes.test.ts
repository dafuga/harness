import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { describe, expect, test } from 'vitest';
import HubShellHost from '../../src/components/projects-sessions/HubShellHost.svelte';
import {
	hubAccountIdentityVisible,
	hubNavForPathname,
	hubShellEnabled,
	hubShellHref,
	hubShellNavItems,
	resolveHubShellScope
} from '../../src/utils/projects-sessions/hubShellRoutes';

const snippet = (html: string) => createRawSnippet(() => ({ render: () => html }));

describe('hub shell plain routes', () => {
	test('nav table matches the HubPagesShell wiring routes in order', () => {
		expect(hubShellNavItems.map((item) => [item.id, item.href])).toEqual([
			['home', '/home'],
			['tasks', '/tasks'],
			['reminders', '/reminders'],
			['agents', '/agents'],
			['projects', '/projects'],
			['scheduled', '/scheduled'],
			['plans', '/plans'],
			['settings', '/settings'],
			['vault', '/vault']
		]);
		for (const item of hubShellNavItems) expect(hubShellHref(item.id)).toBe(item.href);
	});

	test('known pathnames activate their nav item, including detail routes', () => {
		const cases: Array<[string, string | null]> = [
			['/', 'home'],
			['/home', 'home'],
			['/home/', 'home'],
			['/tasks', 'tasks'],
			['/tasks/42', 'tasks'],
			['/reminders', 'reminders'],
			['/agents', 'agents'],
			['/projects', 'projects'],
			['/projects/abc', 'projects'],
			['/projects/abc/designs/boards', 'projects'],
			['/scheduled', 'scheduled'],
			['/plans', 'plans'],
			['/settings', 'settings'],
			['/vault', 'vault']
		];
		for (const [pathname, nav] of cases) expect(hubNavForPathname(pathname)).toBe(nav);
	});

	test('unknown and frameless pathnames activate no nav item', () => {
		for (const pathname of [
			'/invite/p1/i1',
			'/native/h1',
			'/tracker-overview',
			'/x-feed',
			'/about'
		])
			expect(hubNavForPathname(pathname)).toBeNull();
	});
});

describe('hub shell scope and identity', () => {
	test('personal shows only when loaded and authorized, otherwise previous stands', () => {
		const base = { requested: 'personal' as const, previous: 'work' as const };
		expect(resolveHubShellScope({ ...base, loadState: 'loaded', authorized: true })).toBe(
			'personal'
		);
		expect(resolveHubShellScope({ ...base, loadState: 'loading', authorized: true })).toBe('work');
		expect(resolveHubShellScope({ ...base, loadState: 'error', authorized: true })).toBe('work');
		expect(resolveHubShellScope({ ...base, loadState: 'loaded', authorized: false })).toBe('work');
	});

	test('work selects immediately and unknown requests keep the previous scope', () => {
		expect(
			resolveHubShellScope({
				requested: 'work',
				loadState: 'error',
				authorized: false,
				previous: 'personal'
			})
		).toBe('work');
		expect(
			resolveHubShellScope({
				requested: 'both' as never,
				loadState: 'loaded',
				authorized: true,
				previous: 'work'
			})
		).toBe('work');
	});

	test('populated identity shows only after a loaded non-empty name', () => {
		expect(hubAccountIdentityVisible('loaded', 'Daniel')).toBe(true);
		expect(hubAccountIdentityVisible('loading', 'Daniel')).toBe(false);
		expect(hubAccountIdentityVisible('error', 'Daniel')).toBe(false);
		expect(hubAccountIdentityVisible('loaded', '  ')).toBe(false);
		expect(hubAccountIdentityVisible('loaded', null)).toBe(false);
	});
});

describe('hub shell host', () => {
	test('the live gate stays off until the built shell lands', () => {
		expect(hubShellEnabled).toBe(false);
	});

	test('while off or frameless the host renders children with no shell', () => {
		const child = snippet('<p>page</p>');
		const shell = snippet('<p>shell</p>');
		expect(
			render(HubShellHost, { props: { children: child, shell, pathname: '/tasks' } }).body
		).toContain('page');
		expect(
			render(HubShellHost, {
				props: { children: child, shell, pathname: '/invite/p1/i1', enabled: true }
			}).body
		).toContain('page');
		expect(
			render(HubShellHost, { props: { children: child, pathname: '/tasks', enabled: true } }).body
		).toContain('page');
	});

	test('when enabled on a known route the host renders the shell snippet', () => {
		const body = render(HubShellHost, {
			props: {
				children: snippet('<p>page</p>'),
				shell: snippet('<p>shell</p>'),
				pathname: '/projects/abc',
				enabled: true
			}
		}).body;
		expect(body).toContain('shell');
		expect(body).not.toContain('page');
	});
});
