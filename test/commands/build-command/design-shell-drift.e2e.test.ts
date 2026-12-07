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
