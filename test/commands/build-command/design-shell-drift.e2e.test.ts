import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import {
	composeSharedShellArtboard,
	expectedShellSelection,
	extractPageContent,
	loadSharedShell,
	renderSharedShell
} from '../../../src/commands/development-tooling/build-command/designSharedShell';
import { withArtboardPage } from '../../../src/commands/development-tooling/build-command/designReferenceRender';
import { reviewPrompt } from '../../../src/commands/development-tooling/build-command/designSelfCheckReview';
import {
	findTopHeaderBox,
	shellPixelProblems
} from '../../../src/commands/development-tooling/build-command/designShellPixelCheck';
import { loadChromium } from '../../../src/services/planning-collaboration/design-canvas-service/loadChromium';
import { withTempDir } from '../../support/temporary';
import { pageFixtureDraw } from './designPageDrawFixture';

const repoRoot = process.cwd();
const connectFixtureDir = join(
	repoRoot,
	'test/commands/build-command/fixtures/hub-connect-device-page-sj5sis'
);

test(
	'self-check passes approved VaultSettingsPage run-Oh7VAm fixture against the shared Hub shell',
	() =>
		withTempDir('design-vault-oh7vam-pass-', async (root) => {
			const { receipt } = await pageFixtureDraw(root, {
				page: 'VaultSettingsPage',
				subdir: 'vault-settings-page-oh7vam',
				withReferences: false
			});
			expect(receipt.status).toBe('review');
			expect(receipt.checks[0]?.problems).toEqual([]);
		}),
	90_000
);

test(
	'self-check fails HubConnectDevicePage run-Sj5sIS for light-blue top header bar and Home active nav',
	() =>
		withTempDir('design-connect-sj5sis-fail-', async (root) => {
			const { receipt } = await pageFixtureDraw(root, {
				page: 'HubConnectDevicePage',
				subdir: 'hub-connect-device-page-sj5sis',
				withReferences: false
			});
			expect(receipt.status).toBe('blocked');
			const problems = receipt.checks[0]?.problems ?? [];
			for (const board of ['Desktop', 'Tablet', 'Phone']) {
				expect(
					problems.some((p) => p.artboard === board && /top header|header bar/i.test(p.problem))
				).toBe(true);
				expect(
					problems.some((p) => p.artboard === board && /active|settings|more/i.test(p.problem))
				).toBe(true);
				expect(
					problems.some((p) => p.artboard === board && /pixel|shell region/i.test(p.problem))
				).toBe(true);
			}
		}),
	90_000
);

test(
	'self-check catches top header bar light-blue colour drift on approved VaultSettingsPage run-Oh7VAm',
	() =>
		withTempDir('design-vault-header-drift-', async (root) => {
			const { receipt } = await pageFixtureDraw(root, {
				page: 'VaultSettingsPage',
				subdir: 'vault-settings-page-oh7vam',
				withReferences: false,
				mutate: (_layout, html) =>
					html.replace('</style>', '.top{background:var(--hx-color-surface) !important}</style>')
			});
			expect(receipt.status).toBe('blocked');
			const problems = receipt.checks[0]?.problems ?? [];
			for (const board of ['Desktop', 'Tablet', 'Phone']) {
				expect(
					problems.some((p) => p.artboard === board && /top header|header bar/i.test(p.problem))
				).toBe(true);
			}
		}),
	90_000
);

test(
	'app map resolves HubConnectDevicePage under Settings/More, never defaults to Home, and locks composed shell',
	() =>
		withTempDir('design-connect-composed-pass-', async (root) => {
			const shell = await loadSharedShell(repoRoot);
			expect(expectedShellSelection('HubConnectDevicePage')).toEqual({
				sidebar: 'settings',
				phoneTab: 'more'
			});
			expect(expectedShellSelection('HubUnmappedMysteryPage')).toEqual({});
			expect(() =>
				renderSharedShell(shell, 'HubUnmappedMysteryPage', 'desktop', {
					width: 1440,
					height: 900
				})
			).toThrow(/app map|default.*home/i);

			const desktopShell = renderSharedShell(shell, 'HubConnectDevicePage', 'desktop', {
				width: 1440,
				height: 900
			});
			expect(desktopShell.activeNav).toBe('settings');
			expect(desktopShell.markup).toContain(
				'<a class="sidebar-item sidebar-item-current" href="/settings" aria-current="page">'
			);
			const phoneShell = renderSharedShell(shell, 'HubConnectDevicePage', 'phone', {
				width: 390,
				height: 844
			});
			expect(phoneShell.activeTab).toBe('more');

			const sizes = {
				desktop: { width: 1440, height: 960 },
				tablet: { width: 834, height: 1194 },
				phone: { width: 390, height: 844 }
			};
			const files = { desktop: 'Desktop.html', tablet: 'Tablet.html', phone: 'Phone.html' };
			const { receipt } = await pageFixtureDraw(root, {
				page: 'HubConnectDevicePage',
				subdir: 'hub-connect-device-page-sj5sis',
				withReferences: true,
				mutate: (layout) => {
					const raw = readFileSync(join(connectFixtureDir, files[layout]), 'utf8');
					return composeSharedShellArtboard(
						shell,
						'HubConnectDevicePage',
						{ layout, size: sizes[layout] },
						extractPageContent(raw)
					).html;
				}
			});
			expect(receipt.status).toBe('review');
			expect(receipt.checks[0]?.problems).toEqual([]);
		}),
	90_000
);

const multiRowPhoneInner =
	'<style>.vp{padding:16px;background:var(--hx-color-background)}.hd{padding:0;display:flex;flex-direction:column;gap:10px}' +
	'.hd h1{margin:0;font-size:20px;line-height:24px}.sb{height:44px;border-radius:10px;border:1px solid var(--hx-color-border);background:var(--hx-color-surface-card)}' +
	'.act{display:grid;grid-template-columns:1fr 1fr;gap:8px}.btn{height:44px;border-radius:10px;background:var(--hx-color-surface-card);border:1px solid var(--hx-color-border)}' +
	'.pri{background:var(--hx-color-primary);color:var(--hx-color-primary-contrast)}</style>' +
	'<div class="vp"><header class="hd"><h1>Vault</h1><div role="search" class="sb">Search</div><div class="act"><button class="btn">Lock</button><button class="btn pri">Add</button></div></header></div>';

const phoneSnap = (top: Awaited<ReturnType<typeof findTopHeaderBox>>) => ({
	artboard: 'Phone',
	width: 390,
	height: 844,
	...top,
	notes: [],
	cards: [],
	actions: [],
	statusChips: [],
	topIconBadges: [],
	navItems: [],
	activeNavItems: [],
	topNavItems: [],
	tabItems: [],
	activeTabItems: [],
	searchBoxes: [],
	statusBlocks: [],
	lists: [],
	bodyText: 'Vault'
});

test('shellPixelProblems passes multi-row Phone header on canvas background with full-width search and action rows', async () => {
	const shell = await loadSharedShell(repoRoot);
	const size = { width: 390, height: 844 };
	const { html } = composeSharedShellArtboard(
		shell,
		'VaultEntriesPage',
		{ layout: 'phone', size },
		multiRowPhoneInner
	);
	const browser = await (await loadChromium(repoRoot)).launch();
	try {
		const { bytes, top } = await withArtboardPage(
			browser,
			{ html, size, theme: 'light' },
			async (p) => ({
				bytes: await p.screenshot(),
				top: await findTopHeaderBox(p)
			})
		);
		const shot = {
			artboard: 'Phone',
			theme: 'light' as const,
			path: 'Phone.light.png',
			bytes,
			sha256: '0',
			...size
		};
		const snap = phoneSnap(top);
		expect(
			await shellPixelProblems(
				{ browser, root: repoRoot, target: 'the page VaultEntriesPage' },
				[shot],
				[snap]
			)
		).toEqual([]);
		const prompt = await reviewPrompt(
			{
				session: {} as never,
				browser,
				service: {} as never,
				root: repoRoot,
				canvas: 'v',
				target: 'the page VaultEntriesPage',
				round: 0
			},
			[shot],
			[snap],
			'phone'
		);
		expect(prompt).toMatch(/quiet muted connection\/sync status line below the main piece/i);
	} finally {
		await browser.close();
	}
}, 60_000);
