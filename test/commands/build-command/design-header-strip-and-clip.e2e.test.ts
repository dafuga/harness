import { expect, test } from 'vitest';
import {
	coveredTexts,
	spilledTexts
} from '../../../src/commands/development-tooling/build-command/designReferenceOverlaps';
import { withArtboardPage } from '../../../src/commands/development-tooling/build-command/designReferenceRender';
import { assembleSectionArtboard } from '../../../src/commands/development-tooling/build-command/designSectionSplit';
import { reviewPrompt } from '../../../src/commands/development-tooling/build-command/designSelfCheckReview';
import {
	composeSharedShellArtboard,
	loadSharedShell
} from '../../../src/commands/development-tooling/build-command/designSharedShell';
import {
	findTopHeaderBox,
	shellPixelProblems
} from '../../../src/commands/development-tooling/build-command/designShellPixelCheck';
import { artboardSource } from '../../../src/services/planning-collaboration/design-canvas-service/artboardSource';
import { loadChromium } from '../../../src/services/planning-collaboration/design-canvas-service/loadChromium';

const repoRoot = process.cwd();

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

test('coveredTexts and spilledTexts ignore clipped PhoneTabBar entries, Hub shell footers, and sanitized tags', async () => {
	const browser = await (await loadChromium(repoRoot)).launch();
	try {
		const phoneClipHtml = `<!doctype html><html><body style="margin:0"><div class="hub-shell-frame" style="display:flex;flex-direction:column;width:390px;height:844px;overflow:hidden"><div class="hub-shell-content" style="flex:1 1 auto;min-height:0;overflow:hidden;background:#f2efe3"><div class="ve-page" style="background:#f2efe3;height:763px">${Array.from({ length: 12 }, (_, i) => `<div style="height:82px;padding:8px"><strong>Entry ${i}</strong><div>Username</div></div>`).join('')}<p>Vault unlocked · 8 entries</p></div></div><nav style="background:#f5f2e8;padding:12px 6px 32px;border-top:1px solid #ccc">Home 3Tasks 2Reminders Agents More</nav></div></body></html>`;
		await withArtboardPage(
			browser,
			{ html: phoneClipHtml, size: { width: 390, height: 844 } },
			async (p) => {
				expect(await coveredTexts(p)).toEqual([]);
				expect(await spilledTexts(p)).toEqual([]);
			}
		);
		const sanitized = assembleSectionArtboard(
			{ title: 'VaultEntriesPage: desktop', pageClass: 've-page', sharedCss: '' },
			[
				{
					id: 's',
					css: '',
					html: '<link rel="preconnect" href="https://x.test"><base href="/"><form role="search" class="s"><input type="search"></form>'
				}
			],
			{ size: { width: 1440, height: 900 }, hasSharedShell: false }
		);
		expect(() =>
			artboardSource({ ...sanitized, size: { width: 1440, height: 900 } })
		).not.toThrow();
	} finally {
		await browser.close();
	}
}, 60_000);

test('shellPixelProblems passes multi-row Phone header on canvas background and reviewPrompt allows quiet footer', async () => {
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
