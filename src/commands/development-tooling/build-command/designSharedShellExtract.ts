// @harness-uid u_kw7hf3onif
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ShellNavItem, ShellTabItem } from './designSharedShell.types';

/** Convert Svelte atom `<hx-*>` tags from registry components into standard HTML/SVG elements. */
export const stripHxTags = (markup: string): string =>
	markup
		.replace(/<(\/?)hx-svg-([a-z0-9-]+)/gi, '<$1$2')
		.replace(/<(\/?)hx-([a-z0-9-]+)/gi, '<$1$2');

/** Extract the canonical `.sidebar-logo` SVG from `Sidebar.svelte`, falling back cleanly. */
export function extractSidebarLogo(svelte: string): string {
	const matches = [
		...svelte.matchAll(/<hx-svg\b[^>]*class="sidebar-logo"[\s\S]*?<\/hx-svg\s*>/gi)
	].map((m) => stripHxTags(m[0]).replace(/\s+/g, ' ').trim());
	const canonical =
		matches.find((svg) => /viewBox="0 0 14 14"/i.test(svg) && /<rect\b/i.test(svg)) ??
		matches.find((svg) => /<rect\b/i.test(svg) && !/<circle\b/i.test(svg));
	return (
		canonical ??
		'<svg class="sidebar-logo" viewBox="0 0 14 14" aria-hidden="true"><rect width="14" height="14" rx="4" /></svg>'
	);
}

/** Extract the 8 nav icons (`0..6` + `else`) from `Sidebar.DefaultIcon.svelte`. */
export function extractSidebarIcons(svelte: string): string[] {
	const svgs = [...svelte.matchAll(/<hx-svg\b[\s\S]*?<\/hx-svg\s*>/gi)].map((m) =>
		stripHxTags(m[0]).replace(/\s+/g, ' ').trim()
	);
	return svgs.length === 8 ? svgs : defaultSidebarIcons;
}

/** Extract the 5 phone tab icons and CSS from `PhoneTabBar.svelte`. */
export function extractPhoneTabBar(svelte: string): {
	icons: string[];
	css: string;
	tabs: Omit<ShellTabItem, 'iconSvg'>[];
} {
	const styleMatch = /<style>([\s\S]*?)<\/style>/i.exec(svelte);
	const css = styleMatch ? styleMatch[1].trim() : defaultPhoneTabCss;
	const exampleMatch = /export const example = (\{[\s\S]*?\n\t\});/.exec(svelte);
	const tabs = parseTabItems(exampleMatch?.[1]);
	const iconMap = parsePhoneIcons(svelte);
	const icons = [iconMap.home, iconMap.tasks, iconMap.reminders, iconMap.agents, iconMap.more];
	return { icons, css, tabs };
}

function parseTabItems(block: string | undefined): Omit<ShellTabItem, 'iconSvg'>[] {
	if (!block) return defaultPhoneTabs;
	const found: Omit<ShellTabItem, 'iconSvg'>[] = [];
	const itemRe = /\{\s*label:\s*'([^']+)'(?:,\s*count:\s*'([^']+)',\s*tone:\s*'(error|primary)')?/g;
	for (const m of block.matchAll(itemRe)) {
		found.push({
			label: m[1],
			...(m[2] ? { count: m[2], tone: m[3] as 'error' | 'primary' } : {})
		});
	}
	return found.length >= 4 ? found : defaultPhoneTabs;
}

function resolveSvelteAttr(markup: string): string {
	return stripHxTags(markup)
		.replace(/=\{[^?}]*\?\s*([^:}]+?)\s*:\s*([^}]+?)\}/g, (_m, _a, b) => `="${b.trim()}"`)
		.replace(/\s+/g, ' ')
		.trim();
}

function parsePhoneIcons(svelte: string) {
	const wrap = (body: string) =>
		`<svg class="phone-tab-bar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
	const part = (marker: string) => {
		const idx = svelte.indexOf(marker);
		if (idx === -1) return '';
		const start = idx + marker.length;
		const nextElse = svelte.indexOf('{:else', start);
		const closeIf = svelte.indexOf('{/if}', start);
		const stop = nextElse !== -1 && (closeIf === -1 || nextElse < closeIf) ? nextElse : closeIf;
		return stop > start ? resolveSvelteAttr(svelte.slice(start, stop)) : '';
	};
	const more = part('{#if index >= 4}') || defaultPhoneIcons[4];
	const home = part('{:else if index === 0}') || defaultPhoneIcons[0];
	const tasks = part('{:else if index === 1}') || defaultPhoneIcons[1];
	const reminders = part('{:else if index === 2}') || defaultPhoneIcons[2];
	const agents = part('{:else}') || defaultPhoneIcons[3];
	return {
		home: wrap(home),
		tasks: wrap(tasks),
		reminders: wrap(reminders),
		agents: wrap(agents),
		more: wrap(more)
	};
}

/** Extract `brand`, `items` and `settings` from `Sidebar.examples.ts`. */
export function parseSidebarExample(text: string): {
	brand: string;
	items: Omit<ShellNavItem, 'iconSvg'>[];
	settings: Omit<ShellNavItem, 'iconSvg'>;
} {
	const brand = /brand:\s*'([^']+)'/.exec(text)?.[1] ?? 'Harness Hub';
	const itemsBlock = /items:\s*\[([\s\S]*?)\]/.exec(text)?.[1] ?? '';
	const items: Omit<ShellNavItem, 'iconSvg'>[] = [];
	const rowRe =
		/\{\s*label:\s*'([^']+)',\s*href:\s*'([^']+)'(?:,\s*active:\s*true)?(?:,\s*count:\s*'([^']+)',\s*tone:\s*'(error|primary)')?/g;
	for (const m of itemsBlock.matchAll(rowRe)) {
		items.push({
			label: m[1],
			href: m[2],
			...(m[3] ? { count: m[3], tone: m[4] as 'error' | 'primary' } : {})
		});
	}
	const sMatch = /settings:\s*\{\s*label:\s*'([^']+)',\s*href:\s*'([^']+)'/.exec(text);
	const settings = sMatch
		? { label: sMatch[1], href: sMatch[2] }
		: { label: 'Settings', href: '/settings' };
	return { brand, items: items.length >= 6 ? items : defaultNavItems, settings };
}

/** Resolve registered component path from `harness.build.registry.json` when present. */
export async function registryTarget(
	root: string,
	component: string,
	fallback: string
): Promise<string> {
	const raw = await readFile(join(root, 'harness.build.registry.json'), 'utf8').catch(() => '');
	if (!raw) return fallback;
	try {
		const parsed = JSON.parse(raw) as { components?: { component?: string; target?: string }[] };
		return parsed.components?.find((c) => c.component === component)?.target ?? fallback;
	} catch {
		return fallback;
	}
}

export const defaultNavItems: Omit<ShellNavItem, 'iconSvg'>[] = [
	{ label: 'Home', href: '/' },
	{ label: 'Tasks', href: '/tracker-overview', count: '3', tone: 'error' },
	{ label: 'Reminders', href: '/tracker-overview', count: '2', tone: 'primary' },
	{ label: 'Agents', href: '/devices' },
	{ label: 'Projects', href: '/projects' },
	{ label: 'Scheduled', href: '/tracker-overview' },
	{ label: 'Plans', href: '/projects' }
];

export const defaultPhoneTabs: Omit<ShellTabItem, 'iconSvg'>[] = [
	{ label: 'Home' },
	{ label: 'Tasks', count: '3', tone: 'error' },
	{ label: 'Reminders', count: '2', tone: 'primary' },
	{ label: 'Agents' },
	{ label: 'More' }
];

export const defaultSidebarIcons = [
	'<svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 7.2 8 2.6l5.5 4.6v6.2a.7.7 0 0 1-.7.7H9.5V10h-3v4H3.2a.7.7 0 0 1-.7-.7z" /></svg>',
	'<svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"><rect x="2.5" y="3" width="3" height="10" rx=".6" /><rect x="6.5" y="3" width="3" height="6.5" rx=".6" /><rect x="10.5" y="3" width="3" height="8" rx=".6" /></svg>',
	'<svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 10.5V7a4 4 0 0 1 8 0v3.5l1.2 1.5H2.8z" /><path d="M6.5 14h3" /></svg>',
	'<svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="5" width="10" height="8" rx="2" /><path d="M8 5V2.8M1.5 8.5v1.5M14.5 8.5v1.5M6 9h.01M10 9h.01" /></svg>',
	'<svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 4.2a1 1 0 0 1 1-1h2.6l1.4 1.5h5a1 1 0 0 1 1 1v6.3a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1z" /></svg>',
	'<svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"><rect x="2.5" y="3.5" width="11" height="10" rx="1.5" /><path d="M2.5 7h11M5.5 2v3M10.5 2v3" /></svg>',
	'<svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.5h5.2L12.5 5.8v7.7H4z" /><path d="M6.5 8.5h3.5M6.5 11h3.5" /></svg>',
	'<svg class="sidebar-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 5h11M2.5 11h11" /><circle class="sidebar-knob" cx="6" cy="5" r="1.6" /><circle class="sidebar-knob" cx="10.5" cy="11" r="1.6" /></svg>'
];

const defaultPhoneIcons = [
	'<path d="M3.5 11L12 4l8.5 7" /><path d="M6 9.8V20h4.5v-5.5h3V20H18V9.8" />',
	'<rect x="3.5" y="4" width="4" height="16" rx="1" /><rect x="10" y="4" width="4" height="10" rx="1" /><rect x="16.5" y="4" width="4" height="13" rx="1" />',
	'<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" /><path d="M10 20.5a2 2 0 0 0 4 0" />',
	'<rect x="4.5" y="8" width="15" height="11" rx="2.5" /><path d="M12 8V4.5M2.5 12v3M21.5 12v3" /><circle cx="12" cy="3.5" r="1" fill="currentColor" stroke="none" /><circle cx="9" cy="13" r="1.3" fill="currentColor" stroke="none" /><circle cx="15" cy="13" r="1.3" fill="currentColor" stroke="none" />',
	'<circle cx="5" cy="12" r="1.8" fill="currentColor" stroke="none" /><circle cx="12" cy="12" r="1.8" fill="currentColor" stroke="none" /><circle cx="19" cy="12" r="1.8" fill="currentColor" stroke="none" />'
];

export const defaultSidebarCss = `
[data-harness-component='sidebar'].sidebar{position:relative;box-sizing:border-box;display:flex;flex:0 0 220px;flex-direction:column;width:220px;height:100%;padding:18px 12px 20px 12px;background:var(--hx-color-surface);border-right:1px solid var(--hx-color-border)}
[data-harness-component='sidebar'] .sidebar-brand{display:flex;align-items:center;gap:14px;height:24px;padding:0 12px;font-size:15px;font-weight:600;color:var(--hx-color-text);white-space:nowrap}
[data-harness-component='sidebar'] .sidebar-nav{display:flex;flex-direction:column;gap:11px;margin-top:20px}
[data-harness-component='sidebar'] .sidebar-foot{display:flex;flex-direction:column;margin-top:auto}
[data-harness-component='sidebar'] .sidebar-item{display:flex;align-items:center;gap:14px;height:37px;padding:0 12px 0 13px;border-radius:8px;font-size:14px;font-weight:500;color:var(--hx-color-text);text-decoration:none;white-space:nowrap}
[data-harness-component='sidebar'] .sidebar-item-current{background:var(--hx-color-selected)}
[data-harness-component='sidebar'] .sidebar-count{box-sizing:border-box;display:flex;align-items:center;justify-content:center;min-width:20px;height:20px;margin-left:auto;padding:0 6px;border-radius:999px;font-size:11px;font-weight:600;line-height:1;font-variant-numeric:tabular-nums}
[data-harness-component='sidebar'] .sidebar-count-error{background:var(--hx-color-error-fill);color:var(--hx-color-on-error)}
[data-harness-component='sidebar'] .sidebar-count-primary{background:var(--hx-color-primary-fill);color:var(--hx-color-text)}
[data-harness-component='sidebar'] .sidebar-icon{flex:none;width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round}
[data-harness-component='sidebar'] .sidebar-knob{fill:var(--hx-color-surface);stroke:none}
[data-harness-component='sidebar'] .sidebar-logo{flex:none;width:14px;height:14px;fill:var(--hx-color-primary-fill)}
`.trim();

export const defaultPhoneTabCss = `
.phone-tab-bar-bar{display:flex;justify-content:space-between;box-sizing:border-box;width:100%;padding:11px 6px 32px;border-top:1px solid var(--hx-color-border);background:var(--hx-color-background)}
.phone-tab-bar-tab{flex:1 1 0;min-width:0;display:flex;flex-direction:column;align-items:center;gap:3px;font-size:11px;font-weight:600;line-height:14px;color:var(--hx-color-text-supporting)}
.phone-tab-bar-tab-current{color:var(--hx-color-text)}
.phone-tab-bar-ink-muted{display:flex;color:var(--hx-color-text-supporting);font-weight:600}
.phone-tab-bar-ink-current{display:flex;color:var(--hx-color-text);font-weight:700}
.phone-tab-bar-icon-wrap{position:relative;display:flex}
.phone-tab-bar-icon{flex:none;display:block;width:20px;height:20px}
.phone-tab-bar-label{font-size:11px;line-height:14px;white-space:nowrap}
.phone-tab-bar-count{position:absolute;top:-8px;right:-9px;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;min-width:16px;height:16px;padding:0 4px;border-radius:999px;font-size:10px;font-weight:700;line-height:1;white-space:nowrap}
.phone-tab-bar-count-error{background:var(--hx-color-error);color:var(--hx-color-primary-contrast)}
.phone-tab-bar-count-primary{background:var(--hx-color-primary-fill);color:var(--hx-color-text)}
`.trim();
