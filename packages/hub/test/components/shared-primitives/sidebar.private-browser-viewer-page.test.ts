import { readFileSync } from 'node:fs';
import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import Sidebar from '../../../src/components/shared-primitives/Sidebar.svelte';
import { examples } from '../../../src/components/shared-primitives/Sidebar.examples';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

/** The rendered link whose visible text starts with `label`. */
const linkNamed = (body: string, label: string) =>
	(body.match(/<a\b[^>]*>[\s\S]*?<\/a>/g) ?? []).find((link) =>
		visibleText(link).startsWith(label)
	) ?? '';

test('Sidebar PrivateBrowserViewerPage example shows the brand, seven labels, both counts and Settings', () => {
	const { body } = render(Sidebar, { props: examples.PrivateBrowserViewerPage });
	expect(visibleText(body)).toBe(
		'Harness Hub Home Tasks 3 Reminders 2 Agents Projects Scheduled Plans Settings'
	);
	expect(body).toMatch(/class="sidebar sidebar-private sidebar-viewer[^"]*"/);
	expect(body).toContain('sidebar-count-error');
	expect(body).toContain('sidebar-count-primary');
});

test('Sidebar PrivateBrowserViewerPage example marks Tasks as the current page and leaves Home inactive', () => {
	const { body } = render(Sidebar, { props: examples.PrivateBrowserViewerPage });
	expect(linkNamed(body, 'Tasks')).toContain('aria-current="page"');
	expect(linkNamed(body, 'Tasks')).toContain('sidebar-item-current');
	expect(linkNamed(body, 'Home')).not.toContain('aria-current');
	expect(linkNamed(body, 'Home')).not.toContain('sidebar-item-current');
});

test('Sidebar PrivateBrowserViewerPage variant draws other props on the same rail', () => {
	const { body } = render(Sidebar, {
		props: {
			brand: 'Team Hub',
			items: [
				{ label: 'Inbox', href: '/inbox', count: '5', tone: 'error' },
				{ label: 'Notes', href: '/notes', count: '1', tone: 'primary', active: true },
				{ label: 'Calendar', href: '/calendar' }
			],
			settings: { label: 'Preferences', href: '/prefs' },
			variant: 'private-browser-viewer-page'
		}
	});
	expect(visibleText(body)).toBe('Team Hub Inbox 5 Notes 1 Calendar Preferences');
	expect(body).toMatch(/class="sidebar sidebar-private sidebar-viewer[^"]*"/);
	expect(linkNamed(body, 'Notes')).toContain('aria-current="page"');
	expect(linkNamed(body, 'Inbox')).not.toContain('aria-current');
	expect(linkNamed(body, 'Preferences')).toContain('href="/prefs"');
});

const sidebarSource = readFileSync(
	new URL('../../../src/components/shared-primitives/Sidebar.svelte', import.meta.url),
	'utf8'
);
const bandRule = /\.sidebar\.sidebar-viewer \.sidebar-item-current\s*\{([^}]*)\}/;

test('Sidebar PrivateBrowserViewerPage paints the current row with the raised surface token, not the selection tint', () => {
	const band = sidebarSource.match(bandRule)?.[1] ?? '';
	expect(band).toContain('background: var(--hx-color-surface-raised);');
	expect(band).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|--hx-color-selected/i);
});

test('Sidebar PrivateBrowserViewerPage rail is 800px tall and its rule comes after the private rail it overrides', () => {
	const variants = readFileSync(
		new URL('../../../src/lib/styles/sidebar-variants.css', import.meta.url),
		'utf8'
	);
	const privateRail = variants.search(/\]\.sidebar-private\s*\{/);
	const viewerRail = variants.search(/\]\.sidebar-viewer\s*\{/);
	expect(variants).toMatch(/\.sidebar-viewer\s*\{\s*--sidebar-rail-height: 800px;/);
	expect(privateRail).toBeGreaterThan(-1);
	expect(viewerRail).toBeGreaterThan(privateRail);
});

test('Sidebar PrivateBrowserViewerPage marks exactly one row as the band', () => {
	const { body } = render(Sidebar, { props: examples.PrivateBrowserViewerPage });
	expect(body.match(/class="[^"]*sidebar-item-current[^"]*"/g)).toHaveLength(1);
});

test('Sidebar only the PrivateBrowserViewerPage example takes the viewer rail class, so the band rule changes no other page', () => {
	const viewerRails = Object.entries(examples)
		.filter(([, props]) => /class="[^"]*\bsidebar-viewer\b/.test(render(Sidebar, { props }).body))
		.map(([name]) => name);
	expect(viewerRails).toEqual(['PrivateBrowserViewerPage']);
});
