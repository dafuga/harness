import { expect, test } from 'vitest';
import { spilledTexts } from '../../../src/commands/development-tooling/build-command/designReferenceOverlaps';
import { withArtboardPage } from '../../../src/commands/development-tooling/build-command/designReferenceRender';
import { matchFailingSectionIds } from '../../../src/commands/development-tooling/build-command/designSectionSplit';
import type { BoardSnapshot } from '../../../src/commands/development-tooling/build-command/designSelfCheckDefects.types';
import {
	composeSharedShellArtboard,
	loadSharedShell
} from '../../../src/commands/development-tooling/build-command/designSharedShell';
import { productRuleProblems } from '../../../src/commands/development-tooling/build-command/designShellAndRuleChecks';
import { loadChromium } from '../../../src/services/planning-collaboration/design-canvas-service/loadChromium';
import { withTempDir } from '../../support/temporary';
import { pageFixtureDraw } from './designPageDrawFixture';

test(
	'self-check fails HubConnectDevicePage with H path logo inside Hub sidebar (run-izCKjT pattern)',
	() =>
		withTempDir('design-connect-device-izckjt-', async (root) => {
			const injectH = (_layout: string, html: string) =>
				html
					.replace('1440x960', '1440x900')
					.replace('height: 960px', 'height: 900px')
					.replace(
						'<i></i>',
						'<svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true"><rect x="1" y="1" width="26" height="26" rx="7" fill="#f3c33b"/><path d="M8 8v12M20 8v12M8 14h12" stroke="#0d1a26" stroke-width="2.6" fill="none"/></svg>'
					);
			const { receipt } = await pageFixtureDraw(root, {
				page: 'HubConnectDevicePage',
				subdir: 'hub-reminders-page/approved',
				withReferences: false,
				mutate: injectH
			});
			expect(receipt.status).toBe('blocked');
			const problems = receipt.checks[0]?.problems ?? [];
			expect(problems.some((p) => p.artboard === 'Desktop' && /logo/i.test(p.problem))).toBe(true);
			expect(problems.some((p) => p.artboard === 'Tablet' && /logo/i.test(p.problem))).toBe(true);
		}),
	90_000
);

test(
	'self-check fails .vault-brand V-path SVG and .sidebar-brand::before pseudo-element glyph',
	() =>
		withTempDir('design-brand-pseudo-override-', async (root) => {
			const shell = await loadSharedShell(process.cwd());
			const desktopCss = `<style>[data-harness-component='sidebar'] .sidebar-brand::before{content:"V"}</style><main><h1>Vault</h1></main>`;
			expect(
				composeSharedShellArtboard(
					shell,
					'VaultSettingsPage',
					{ layout: 'desktop', size: { width: 1440, height: 900 } },
					desktopCss
				).html
			).toContain('.sidebar-brand::before');

			const injectVaultHeader = (layout: string, html: string) => {
				if (layout === 'desktop') {
					return html.replace(
						'</style>',
						'aside .brand::before{content:"V";display:inline-block}</style>'
					);
				}
				if (layout === 'phone') {
					return html.replace(
						'<header',
						'<header><div class="vault-brand"><svg width="16" height="16" viewBox="0 0 16 16"><path d="M3 3l5 10 5-10"/></svg>Harness Hub</div></header><header'
					);
				}
				return html;
			};
			const { receipt } = await pageFixtureDraw(root, {
				page: 'VaultSettingsPage',
				subdir: 'hub-reminders-page/approved',
				withReferences: false,
				mutate: (l, h) =>
					injectVaultHeader(
						l,
						h.replace('1440x960', '1440x900').replace('height: 960px', 'height: 900px')
					)
			});
			expect(receipt.status).toBe('blocked');
			const problems = receipt.checks[0]?.problems ?? [];
			expect(problems.some((p) => p.artboard === 'Desktop' && /logo/i.test(p.problem))).toBe(true);
			expect(problems.some((p) => p.artboard === 'Phone' && /logo/i.test(p.problem))).toBe(true);
		}),
	90_000
);

test('productRuleProblems quotes matched personal handles for section isolation and spilledTexts ignores <=2px subpixel font ascent', async () => {
	const snap: BoardSnapshot = {
		artboard: 'Desktop',
		width: 1440,
		height: 900,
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
		bodyText: 'Vault entries Atlas Mail dana.ruiz Updated 3 days ago'
	};
	const found = productRuleProblems([snap], false, 'the page VaultEntriesPage');
	expect(found[0]?.problem).toContain('"dana.ruiz"');
	const sections = [
		{ id: 'header', css: '', html: '<header><h1>Vault</h1></header>' },
		{ id: 'entries', css: '', html: '<section><article>Atlas Mail dana.ruiz</article></section>' },
		{ id: 'footer', css: '', html: '<footer>Vault unlocked</footer>' }
	];
	expect(matchFailingSectionIds(sections, `- ${found[0]?.problem ?? ''}`)).toEqual(['entries']);

	const browser = await (await loadChromium(process.cwd())).launch();
	try {
		const html =
			'<!doctype html><html><body style="margin:0;padding:20px;font-family:sans-serif">' +
			'<header style="height:21px;border-top:1px solid #ccc;background:#f2efe3"><h1 style="margin:0;font-size:20px;line-height:20px">Vault</h1></header>' +
			'</body></html>';
		await withArtboardPage(browser, { html, size: { width: 400, height: 120 } }, async (p) => {
			expect(await spilledTexts(p)).toEqual([]);
		});
	} finally {
		await browser.close();
	}
}, 60_000);

test('composeSharedShellArtboard resets -webkit-font-smoothing to auto on sidebar and phone-tab-bar (#1361)', async () => {
	const shell = await loadSharedShell(process.cwd());
	const pageHtml =
		'<style>body,*{ -webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale; }</style>' +
		'<main><h1>Settings</h1></main>';
	const desktop = composeSharedShellArtboard(
		shell,
		'HubSettingsPage',
		{ layout: 'desktop', size: { width: 1440, height: 900 } },
		pageHtml
	);
	const phone = composeSharedShellArtboard(
		shell,
		'HubSettingsPage',
		{ layout: 'phone', size: { width: 390, height: 844 } },
		pageHtml
	);
	const browser = await (await loadChromium(process.cwd())).launch();
	try {
		await withArtboardPage(
			browser,
			{ html: desktop.html, size: { width: 1440, height: 900 } },
			async (p) => {
				const smoothing = await p
					.locator("[data-harness-component='sidebar'] .sidebar-item")
					.first()
					.evaluate((el) =>
						globalThis.getComputedStyle(el).getPropertyValue('-webkit-font-smoothing')
					);
				expect(smoothing).toBe('auto');
			}
		);
		await withArtboardPage(
			browser,
			{ html: phone.html, size: { width: 390, height: 844 } },
			async (p) => {
				const smoothing = await p
					.locator("[data-harness-component='phone-tab-bar'] .phone-tab-bar-label")
					.first()
					.evaluate((el) =>
						globalThis.getComputedStyle(el).getPropertyValue('-webkit-font-smoothing')
					);
				expect(smoothing).toBe('auto');
			}
		);
	} finally {
		await browser.close();
	}
}, 60_000);
