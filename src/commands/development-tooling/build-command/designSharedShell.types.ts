// @harness-uid u_kw7hf3onif
import type { ReferenceLayout } from './designReferenceArtboards.types';

export interface ShellNavItem {
	label: string;
	href: string;
	iconSvg: string;
	count?: string;
	tone?: 'error' | 'primary';
}

export interface ShellTabItem {
	label: string;
	iconSvg: string;
	count?: string;
	tone?: 'error' | 'primary';
}

export interface SharedHubShell {
	brand: string;
	logoSvg: string;
	navItems: ShellNavItem[];
	settingsItem: ShellNavItem;
	phoneTabs: ShellTabItem[];
	sidebarCss: string;
	phoneTabBarCss: string;
	lightTokensCss: string;
	darkTokensCss: string;
}

export interface SharedShellLayout {
	layout: ReferenceLayout;
	activeNav: string;
	activeTab: string;
	markup: string;
	css: string;
}
