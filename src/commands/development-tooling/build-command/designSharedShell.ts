// @harness-uid u_kw7hf3onif
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { ArtboardSize } from '../../../../packages/reports/src/utils/planning-collaboration/designCanvas.types';
import type { ReferenceLayout } from './designReferenceArtboards.types';
import type {
	SharedHubShell,
	SharedShellLayout,
	ShellNavItem,
	ShellTabItem
} from './designSharedShell.types';
import { isMappedHubAppPage, requireShellSelection } from './designHubAppMap';
import {
	defaultPhoneTabCss,
	defaultSidebarCss,
	extractPhoneTabBar,
	extractSidebarIcons,
	extractSidebarLogo,
	parseSidebarExample,
	registryTarget
} from './designSharedShellExtract';
import { escHtml } from './designSharedShellHtml';
import { loadThemeTokens } from './designSharedShellTokens';
export { expectedShellSelection, requireShellSelection } from './designHubAppMap';
export { extractPageContent } from './designSharedShellHtml';

const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();

/** Whether a target explicitly names a standalone overlay, game, or non-Hub-shell screen. */
export function isNonShellTarget(target: string): boolean {
	const clean = target.replace(/^the page\s+/i, '').trim();
	return (
		/(?:Dialog|Sheet|Modal|Drawer|Popover|Overlay)\b/i.test(clean) ||
		/(?:^|[^a-z])Game|^HubGame/i.test(clean)
	);
}

/** Whether a page target belongs to the shared Harness Hub application shell. */
export function usesHubShell(target: string): boolean {
	if (isNonShellTarget(target)) return false;
	if (isMappedHubAppPage(target)) return true;
	const clean = target.replace(/^the page\s+/i, '').trim();
	return /^(?:Hub|Vault|Tracker|Private|Lists|Reminders|Tasks|Plans|Scheduled|ConnectDevice|NewDevice|Xfeed)/i.test(
		clean
	);
}

/** Load the canonical `Sidebar` and `PhoneTabBar` layout components from the project's registry. */
export async function loadSharedShell(root: string): Promise<SharedHubShell> {
	const sideTarget = await registryTarget(
		root,
		'Sidebar',
		'packages/hub/src/components/shared-primitives/Sidebar.svelte'
	);
	const phoneTarget = await registryTarget(
		root,
		'PhoneTabBar',
		'packages/hub/src/components/shared-primitives/PhoneTabBar.svelte'
	);
	const sideDir = dirname(sideTarget);
	const [sideSvelte, iconsSvelte, examplesTs, sideCss, phoneSvelte, tokens] = await Promise.all([
		readFile(join(root, sideTarget), 'utf8').catch(() => ''),
		readFile(join(root, sideDir, 'Sidebar.DefaultIcon.svelte'), 'utf8').catch(() => ''),
		readFile(join(root, sideDir, 'Sidebar.examples.ts'), 'utf8').catch(() => ''),
		readFile(join(root, 'packages/hub/src/lib/styles/sidebar-base.css'), 'utf8').catch(() => ''),
		readFile(join(root, phoneTarget), 'utf8').catch(() => ''),
		loadThemeTokens(root)
	]);
	const parsed = parseSidebarExample(examplesTs);
	const icons = extractSidebarIcons(iconsSvelte);
	const phone = extractPhoneTabBar(phoneSvelte);
	return {
		brand: parsed.brand,
		logoSvg: extractSidebarLogo(sideSvelte),
		navItems: parsed.items.map((item, i) => ({ ...item, iconSvg: icons[i] })),
		settingsItem: { ...parsed.settings, iconSvg: icons[7] },
		phoneTabs: phone.tabs.map((tab, i) => ({ ...tab, iconSvg: phone.icons[i] })),
		sidebarCss: sideCss ? sideCss.replace(/height:\s*898px;/g, 'height: 100%;') : defaultSidebarCss,
		phoneTabBarCss: phone.css || defaultPhoneTabCss,
		lightTokensCss: tokens.light,
		darkTokensCss: tokens.dark
	};
}

function renderNavItem(item: ShellNavItem, active: boolean) {
	const cls = active ? 'sidebar-item sidebar-item-current' : 'sidebar-item';
	const cur = active ? ' aria-current="page"' : '';
	const badge = item.count
		? `<span class="sidebar-count sidebar-count-${item.tone ?? 'primary'}">${escHtml(String(item.count))}</span>`
		: '';
	return `<a class="${cls}" href="${escHtml(item.href)}"${cur}>${item.iconSvg}<span>${escHtml(item.label)}</span>${badge}</a>`;
}

function renderTabItem(tab: ShellTabItem, active: boolean) {
	const cls = active ? 'phone-tab-bar-tab phone-tab-bar-tab-current' : 'phone-tab-bar-tab';
	const ink = active ? 'phone-tab-bar-ink-current' : 'phone-tab-bar-ink-muted';
	const cur = active ? ' aria-current="page"' : '';
	const badge = tab.count
		? `<span class="phone-tab-bar-count phone-tab-bar-count-${tab.tone === 'error' ? 'error' : 'primary'}">${escHtml(String(tab.count))}</span>`
		: '';
	return `<div class="${cls}"${cur}><span class="phone-tab-bar-icon-wrap"><span class="phone-tab-bar-ink ${ink}">${tab.iconSvg}</span>${badge}</span><span class="phone-tab-bar-label phone-tab-bar-ink ${ink}">${escHtml(tab.label)}</span></div>`;
}

/** Build the shared shell HTML wrapper and CSS for one layout size with a `<!-- PAGE_CONTENT -->` slot. */
export function renderSharedShell(
	shell: SharedHubShell,
	target: string,
	layout: ReferenceLayout,
	size: ArtboardSize
): SharedShellLayout {
	const { sidebar: activeNav, phoneTab: activeTab } = requireShellSelection(target);
	const headerLockSel = [
		".hub-shell-content > :not(.card):not(article):not([role='dialog']):not([aria-modal='true'])",
		'.hub-shell-content > header',
		".hub-shell-content > :not(.card):not(article):not([role='dialog']):not([aria-modal='true']) > header",
		'.hub-shell-content > .topbar',
		".hub-shell-content > :not(.card):not(article):not([role='dialog']):not([aria-modal='true']) > .topbar",
		".hub-shell-content > [data-harness-component='page-header']",
		".hub-shell-content > :not(.card):not(article):not([role='dialog']):not([aria-modal='true']) > [data-harness-component='page-header']"
	].join(',');
	const frameCss = `
html,body{width:${size.width}px;max-width:100%;height:${size.height}px;margin:0;padding:0;overflow:hidden;background:var(--hx-color-background);color:var(--hx-color-text);font-family:var(--hx-font-family-body,Inter,ui-sans-serif,system-ui,sans-serif)}
.hub-shell-frame{display:flex;width:${size.width}px;height:${size.height}px;overflow:hidden;background:var(--hx-color-background) !important;color:var(--hx-color-text)}
.hub-shell-phone{flex-direction:column}
.hub-shell-content{flex:1 1 auto;min-width:0;min-height:0;overflow:hidden;display:flex;flex-direction:column;background:var(--hx-color-background)}
${headerLockSel}{background:var(--hx-color-background) !important;background-color:var(--hx-color-background) !important}
[data-harness-component='sidebar'],[data-harness-component='sidebar'] *,[data-harness-component='phone-tab-bar'],[data-harness-component='phone-tab-bar'] *{-webkit-font-smoothing:auto !important;-moz-osx-font-smoothing:auto !important}
[data-harness-component='sidebar'].sidebar{width:220px !important;flex:0 0 220px !important;height:100% !important;min-height:${size.height}px !important;background:var(--hx-color-surface) !important;border-right:1px solid var(--hx-color-border) !important}
[data-harness-component='sidebar'] .sidebar-slot:empty{display:none}
[data-harness-component='phone-tab-bar']{--phone-tab-bar-icon-size:20px;background:var(--hx-color-background) !important;border-top:1px solid var(--hx-color-border) !important}
[data-harness-component='sidebar'] .sidebar-count-primary,.phone-tab-bar-count-primary{color:var(--hx-color-text)}
[data-harness-component='sidebar'] .sidebar-brand::before,[data-harness-component='sidebar'] .sidebar-brand::after{content:none !important;display:none !important}
[data-harness-component='sidebar'] .sidebar-logo{display:block !important;width:14px !important;height:14px !important;fill:var(--hx-color-primary-fill) !important}`.trim();

	if (layout === 'phone') {
		const tabs = shell.phoneTabs.map((t) => renderTabItem(t, norm(t.label) === activeTab)).join('');
		const nav = `<nav class="phone-tab-bar-bar" aria-label="Primary" data-harness-component="phone-tab-bar">${tabs}</nav>`;
		return {
			layout,
			activeNav,
			activeTab,
			markup: `<div class="hub-frame hub-shell-frame hub-shell-phone"><div class="hub-shell-content"><!-- PAGE_CONTENT --></div>${nav}</div>`,
			css: `${shell.phoneTabBarCss}\n${frameCss}`
		};
	}
	const links = shell.navItems
		.map((item) => renderNavItem(item, norm(item.label) === activeNav))
		.join('');
	const foot = renderNavItem(shell.settingsItem, norm(shell.settingsItem.label) === activeNav);
	const aside = `<aside class="sidebar" data-harness-component="sidebar"><div class="sidebar-brand">${shell.logoSvg}<span>${escHtml(shell.brand)}</span></div><nav class="sidebar-nav" aria-label="Primary">${links}</nav><div class="sidebar-foot">${foot}</div></aside>`;
	return {
		layout,
		activeNav,
		activeTab,
		markup: `<div class="hub-frame hub-shell-frame">${aside}<div class="hub-shell-content"><!-- PAGE_CONTENT --></div></div>`,
		css: `${shell.sidebarCss}\n${frameCss}`
	};
}

/** Whether `html` already includes a full document wrapper and artboard size metadata. */
export const isFullArtboardHtml = (html: string): boolean =>
	/^\s*(?:<!doctype|<html\b)/i.test(html) || /<meta\s+name=["']artboard-size["']/i.test(html);

/** Compose page-content markup and styles inside the shared Hub shell artboard. */
export function composeSharedShellArtboard(
	shell: SharedHubShell,
	target: string,
	board: { layout: ReferenceLayout; size: ArtboardSize },
	contentHtml: string
): { rendered: SharedShellLayout; html: string } {
	const { layout, size } = board;
	const rendered = renderSharedShell(shell, target, layout, size);
	const styles: string[] = [];
	const stripped = contentHtml.replace(/<style\b[^>]*>([\s\S]*?)<\/style>/gi, (_m, css) => {
		styles.push(String(css).trim());
		return '';
	});
	const bodyMatch = /<body\b[^>]*>([\s\S]*?)<\/body>/i.exec(stripped);
	const inner = (bodyMatch ? bodyMatch[1] : stripped)
		.replace(/<meta\b[^>]*name=["']artboard-size["'][^>]*>/gi, '')
		.replace(/<title\b[^>]*>[\s\S]*?<\/title>/gi, '')
		.trim();
	const body = rendered.markup.replace('<!-- PAGE_CONTENT -->', inner);
	const shellTokens = `/* HARNESS_SHELL_TOKENS_START */\n${shell.lightTokensCss}\n${shell.darkTokensCss}\n/* HARNESS_SHELL_TOKENS_END */`;
	const shellFrame = `/* HARNESS_SHELL_FRAME_START */\n${rendered.css}\n/* HARNESS_SHELL_FRAME_END */`;
	const allCss = [...styles, shellTokens, shellFrame].join('\n');
	const box = `${size.width}x${size.height}`;
	const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="artboard-size" content="${box}"><title>${escHtml(target)}: ${layout}</title><style>${allCss}</style></head><body>${body}</body></html>`;
	return { rendered, html };
}
