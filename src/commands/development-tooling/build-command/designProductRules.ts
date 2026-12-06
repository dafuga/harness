// @harness-uid u_kw7hf3onif
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { HubShellContract } from './designProductRules.types';

const sidebarExamplePath = 'packages/hub/src/components/shared-primitives/Sidebar.examples.ts';
const defaultShell: HubShellContract = {
	brand: 'Harness Hub',
	sidebarItems: [
		'Home',
		'Tasks',
		'Reminders',
		'Agents',
		'Projects',
		'Scheduled',
		'Plans',
		'Settings'
	],
	phoneTabs: ['Home', 'Tasks', 'Reminders', 'Agents', 'More']
};

/** Read canonical Harness Hub sidebar brand and links from Sidebar.examples.ts, falling back cleanly. */
export async function hubShellContract(root?: string): Promise<HubShellContract> {
	if (!root) return defaultShell;
	const text = await readFile(join(root, sidebarExamplePath), 'utf8').catch(() => '');
	if (!text) return defaultShell;
	const brand = /brand:\s*'([^']+)'/.exec(text)?.[1] ?? defaultShell.brand;
	const labels = [...text.matchAll(/label:\s*'([^']+)'/g)].map((m) => m[1]);
	if (labels.length < 6) return { ...defaultShell, brand };
	const endIdx = labels.indexOf('Settings');
	const sidebarItems = endIdx !== -1 ? labels.slice(0, endIdx + 1) : labels.slice(0, 8);
	return { brand, sidebarItems, phoneTabs: defaultShell.phoneTabs };
}

/** Harness product and design-pattern rules fed into drawer prompts and self-check review. */
export async function designProductRules(root?: string): Promise<string[]> {
	const shell = await hubShellContract(root);
	return [
		`Use the ONE shared ${shell.brand} layout for Hub/Vault/Tracker pages: desktop/tablet left sidebar branded "${shell.brand}" with (${shell.sidebarItems.join(', ')}), and phone bottom tab bar with (${shell.phoneTabs.join(', ')}). Never invent a separate app (like "Harness Vault") or custom top-nav bar (like "Projects / Devices / Settings").`,
		'Define light colours on :root (color-scheme: light) and dark colours on :root[data-theme="dark"] (color-scheme: dark). Never put dark surface tokens on :root; all light renders must render light and all dark renders must render dark.',
		'Design-patterns rule 7: lay out collection/entry/overview lists as compact square tiles in a 2-4 column grid on desktop and tablet (never full-width stacked chevron rows), unless existing shipped code or approved reference pictures specifically show a chronological feed or dense action rows.',
		'Keep state and data consistent: if status says locked/signed-out/empty/unavailable (such as "Vault locked" or "Locked"), hide protected entries and usernames instead of still listing them.',
		'Device trust uses Google sign-in and phone Face ID approval ("New device signed in with your Google account — approve on your phone") with waiting/approved/denied states: NEVER draw pairing codes, QR codes, expiry timers, or sign-in location metadata (city/IP).',
		'Draw only capabilities the real codebase implements (check Hub/Vault/broker sources; never invent Password Generator, Secure notes, or Payment cards tabs) and use neutral sample data (Atlas, Birch, Cedar, Studio Mac), never personal names or handles.',
		'Keep the visible <h1> page title, search bar placement (never inside a card on phone when top-level on desktop/tablet), and status block near the content consistent across Desktop, Tablet, and Phone.'
	];
}
