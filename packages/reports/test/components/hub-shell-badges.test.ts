import { readFileSync } from 'node:fs';
import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import AppShell from '../../src/components/projects-sessions/hub-home/AppShell.svelte';
import type { HubPageId } from '../../src/components/projects-sessions/hub-home/hubPagesShell.types';

const readStyle = (name: string) =>
	readFileSync(new URL(`../../src/lib/styles/hub-home/${name}`, import.meta.url), 'utf8');

const strip = (html: string) => html.replace(/<!--.*?-->/g, '');
const renderShell = (activePage: HubPageId) =>
	strip(
		render(AppShell, {
			props: {
				activePage,
				scope: 'both',
				alerts: { overloaded: 0, needsYou: 3, remindersDue: 2, vaultPending: 1 },
				onNavigate: () => {},
				onScopeChange: () => {},
				onOpenVault: () => {}
			}
		}).body
	);
const svgFor = (html: string, attr: string) => {
	const tag = attr === 'class="hs-more"' ? 'details' : 'button';
	return (
		html.match(
			new RegExp(`<${tag}[^>]*${attr}[^>]*>[\\s\\S]*?<svg[^>]*>([\\s\\S]*?)</svg>`)
		)?.[1] ?? ''
	);
};

test('shell badges share active theme tokens across base and opus stylesheets', () => {
	const base = readStyle('personal-shell.css');
	const opus = readStyle('opus-shell.css');
	for (const rule of [
		'box-sizing: border-box;',
		'background: var(--hx-color-selected);',
		'font-variant-numeric: var(--hx-style-numeric-tabular);',
		".hs-nav-item[aria-current='page'] .hs-badge",
		'background: var(--hx-color-primary);',
		'color: var(--hx-color-primary-contrast);'
	])
		expect(base).toContain(rule);
	expect(opus).toMatch(
		/\.hs-sidebar\s+\.hs-nav-item\[aria-current='page'\]\s+\.hs-badge\s*\{[^}]*background:\s*var\(--hx-color-primary\);[^}]*color:\s*var\(--hx-color-primary-contrast\);/
	);
	expect(opus).not.toMatch(
		/\.hs-sidebar\s+\.hs-nav-item\[aria-current='page'\]\s+\.hs-badge\s*\{[^}]*#f3c33b/
	);
	expect(opus).not.toContain('margin-left: 24px;');
});

test('tablet rail and phone tabbar anchor badges without leaking into More popup rows', () => {
	const responsive = readStyle('personal-shell-responsive.css');
	for (const rule of [
		'.hs-shell .hs-sidebar .hs-nav-item .hs-badge',
		'.hs-tabbar > .hs-nav-item > .hs-badge',
		'.hs-tabbar .hs-more > summary > .hs-badge',
		'left: calc(50% + var(--hx-space-4));',
		'bottom: calc(100% + var(--hx-space-14));',
		'.hs-more-list .hs-nav-item',
		'min-height: 44px;',
		'.hs-more-list .hs-badge'
	])
		expect(responsive).toContain(rule);
	expect(responsive).not.toMatch(/\.hs-tabbar\s+\.(?:hs-nav-item|hs-badge)\s*\{/);
	expect(readStyle('opus-shell.css')).toContain(
		".hs-shell .hs-tabbar .hs-more > summary[aria-current='page']"
	);
});

test('AppShell renders exact Opus 1797762855-ea72 SVG shapes and highlights More on overflow pages', () => {
	const html = renderShell('home');
	const expected: Record<string, string[]> = {
		'data-page="home"': ['d="M3 10.5 12 3l9 7.5"', 'd="M5.5 9.5V20h13V9.5"'],
		'data-page="tasks"': ['width="5" height="15" rx="1.2"', 'width="5" height="10.5" rx="1.2"'],
		'data-page="projects"': [
			'd="M3.5 7.5a2 2 0 0 1 2-2h4.2l2 2.2h6.8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"'
		],
		'data-page="agents"': ['cx="9" cy="8.5" r="3.2"', 'cx="16.8" cy="9.5" r="2.3"'],
		'data-page="computers"': ['x="5" y="5" width="14" height="10" rx="1.6"', 'd="M2.5 18.500h19"'],
		'data-page="reminders"': [
			'cx="12" cy="13" r="7.2"',
			'd="M12 9v4l2.6 1.8M4 6.5 6.8 4M20 6.5 17.2 4"'
		],
		'data-page="plans"': [
			'x="4.5" y="4.5" width="15" height="15" rx="1.5"',
			'd="M8.5 9h7M8.5 12.5h7M8.5 16h4.5"'
		],
		'data-action="vault"': [
			'x="5" y="10.5" width="14" height="9.5" rx="2"',
			'cx="12" cy="15.2" r="1.2"'
		],
		'data-page="settings"': [
			'd="M4 7h9M17 7h3M4 17h3M11 17h9"',
			'cx="15" cy="7" r="2"',
			'cx="9" cy="17" r="2"'
		],
		'data-action="search"': ['cx="11" cy="11" r="6.5"', 'd="m16 16 4.2 4.2"'],
		'class="hs-more"': [
			'x="4" y="4" width="6.5" height="6.5" rx="1.5"',
			'x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"'
		]
	};
	for (const [attr, fragments] of Object.entries(expected)) {
		const svg = svgFor(html, attr);
		for (const fragment of fragments) expect(svg, `${attr} ${fragment}`).toContain(fragment);
	}
	for (const page of ['computers', 'reminders', 'plans', 'settings'] as const) {
		const summary = renderShell(page).match(/<summary class="hs-nav-item"[^>]*>/)?.[0] ?? '';
		expect(summary, page).toContain('aria-current="page"');
	}
	for (const page of ['home', 'tasks', 'projects', 'agents'] as const) {
		const summary = renderShell(page).match(/<summary class="hs-nav-item"[^>]*>/)?.[0] ?? '';
		expect(summary, page).not.toContain('aria-current="page"');
	}
});
test('phone summary yields space to Open app and uses the compact Opus header', () => {
	const project = readStyle('page-contracts.css').split('@media (max-width: 719px)').at(-1)!;
	expect(project).toContain('flex: 1 1 120px');
	expect(project).toContain('min-height: 42px');
	const phone = readStyle('personal-shell-responsive.css')
		.split('.hs-shell .hs-main > .hs-content {')
		.at(-1)!;
	expect(phone.split('}')[0]).toContain('padding-top: var(--hx-space-8)');
	expect(phone.split('}')[0]).toContain('gap: var(--hx-space-10)');
});
