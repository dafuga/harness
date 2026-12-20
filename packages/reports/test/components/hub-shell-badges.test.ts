import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const readStyle = (name: string) =>
	readFileSync(new URL(`../../src/lib/styles/hub-home/${name}`, import.meta.url), 'utf8');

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
});
