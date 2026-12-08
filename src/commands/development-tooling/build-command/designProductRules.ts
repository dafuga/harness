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
export async function designProductRules(
	root?: string,
	options?: { includeHubShell?: boolean }
): Promise<string[]> {
	const shell = await hubShellContract(root);
	const hubShellRule =
		options?.includeHubShell === false
			? []
			: [
					`Use the ONE shared ${shell.brand} layout for Hub/Vault/Tracker pages: desktop/tablet left sidebar branded "${shell.brand}" with (${shell.sidebarItems.join(', ')}), phone bottom tab bar with (${shell.phoneTabs.join(', ')}), and a top header bar on the same canvas background (var(--hx-color-background), cream in light mode — never a light-blue var(--hx-color-surface) band) with active nav matching the page's place in the Hub app map (if a page has no direct nav entry, map its owning section in designHubAppMap.ts instead of defaulting to Home). Never invent a separate app (like "Harness Vault") or custom top-nav bar (like "Projects / Devices / Settings").`
				];
	return [
		...hubShellRule,
		'Define light colours on :root (color-scheme: light) and dark colours on :root[data-theme="dark"] (color-scheme: dark), unless the screen is intentionally dark-only (color-scheme: dark with no light overrides). Never put dark surface tokens on :root for dual-theme pages; all light renders must render light and all dark renders must render dark.',
		'Lay out new collection/entry/feed/overview lists as compact near-square tiles in a multi-column tile grid on EVERY viewport (3-4 columns on desktop, 2-3 on tablet, 2 columns on phone; never full-width stacked rows or wide flat horizontal bars > 2.6:1), unless existing shipped code or approved reference pictures show row lists (such as n79x63 overview cards or dense action rows). Size tiles to their content with comfortable typography and padding so they stay compact and balanced without huge empty vertical gaps.',
		'Scale Desktop and Tablet typography and layout to the viewport: keep Desktop and Tablet body text at least as large as Phone body text (>= 15-16px body, >= 16-18px tile titles), and let Desktop and Tablet main content fill the full available width (no narrow centered inner frame leaving empty margins).',
		'Keep state and data consistent: if status says locked/signed-out/empty/unavailable (such as "Vault locked" or "Locked"), hide protected entries and usernames instead of still listing them.',
		'Device trust uses Google sign-in and phone Face ID approval with number-match verification (new device shows a number, phone approval shows 3 numbers to tap the match, then Face ID) and waiting/approved/denied states; rough sign-in location (city or region) is fine. Never name pages, dialogs, or flows "pairing" (use device-trust / connect-device naming). NEVER draw flows where the user must type a pairing code or scan a QR code to pair.',
		'Draw only capabilities the real codebase implements (check Hub/Vault/broker sources; never invent Password Generator, Secure notes, or Payment cards tabs) and use neutral sample data (Atlas, Birch, Cedar, Studio Mac), never personal names or handles.',
		'Use plain user-facing product copy; never include internal, benchmark, or debug jargon (such as "Run time not measured" in footers, internal timing/telemetry, or placeholder/TODO text) in footers, status lines, or cards. A plain muted "Not measured" or "Not recorded" value is allowed when a real field has no data.',
		'Keep the visible <h1> page title, search bar placement (never inside a card on phone when top-level on desktop/tablet), and status block near the content consistent across Desktop, Tablet, and Phone.'
	];
}
