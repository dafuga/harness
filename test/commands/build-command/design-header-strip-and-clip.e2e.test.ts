import { expect, test } from 'vitest';
import {
	coveredTexts,
	spilledTexts
} from '../../../src/commands/development-tooling/build-command/designReferenceOverlaps';
import { withArtboardPage } from '../../../src/commands/development-tooling/build-command/designReferenceRender';
import {
	assembleSectionArtboard,
	matchFailingSectionIds
} from '../../../src/commands/development-tooling/build-command/designSectionSplit';
import { extractedOutlineResult } from '../../../src/commands/development-tooling/build-command/designSectionPrompts';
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

const round0GutterSections = [
	{
		id: 'page-header',
		css: '#page-header{display:flex}',
		html: '<header id="page-header"><h1>Vault entries</h1></header>'
	},
	{
		id: 'entry-tiles',
		css: '#entry-tiles{display:grid;grid-template-columns:repeat(4,1fr)}',
		html: '<section id="entry-tiles"><article class="tile"><strong>Atlas monitor</strong></article></section>'
	},
	{
		id: 'quiet-status',
		css: '#quiet-status{margin-left:-24px}',
		html: '<footer id="quiet-status"><p class="quiet-status__text">Vault unlocked on this device.</p></footer>'
	}
];

const gutterBaseOutline = {
	title: 'VaultEntriesPage: desktop',
	pageClass: 'vault-entries-page',
	sharedCss: 'body{margin:0}.vault-entries-page{background:#f2efe3}'
};

test('fix rounds isolate per-section CSS out of sharedCss, pad .pageClass gutter, and match landmark+quoted sections', async () => {
	const size = { width: 1440, height: 900 };
	const round0 = assembleSectionArtboard(gutterBaseOutline, round0GutterSections, {
		size,
		hasSharedShell: false
	});
	const finding =
		"Desktop: Content column has no side gutter. The tile grid and the 'Vault unlocked on this device.' line start flush at the sidebar edge.";
	expect(matchFailingSectionIds(round0GutterSections, finding)).toEqual([
		'entry-tiles',
		'quiet-status'
	]);
	const reused = extractedOutlineResult(
		{
			root: repoRoot,
			target: 'the page VaultEntriesPage',
			layout: 'desktop',
			pictures: [],
			brief: 'Vault',
			compare: false,
			fix: `Fix:\n- ${finding}\n\n${round0.html}`
		},
		size,
		finding
	);
	expect(reused?.outline.sharedCss).not.toContain('#quiet-status');
	expect(reused?.outline.sharedCss).not.toContain('#entry-tiles');
	expect(reused?.existingResults?.find((r) => r.id === 'entry-tiles')?.css).toContain(
		'#entry-tiles'
	);
	const fixed = [
		reused!.existingResults![0],
		reused!.existingResults![1],
		{
			id: 'quiet-status',
			css: '.quiet-status__text{margin:0}',
			html: round0GutterSections[2].html
		}
	];
	const round1 = assembleSectionArtboard(reused!.outline, fixed, { size, hasSharedShell: false });
	const browser = await (await loadChromium(repoRoot)).launch();
	try {
		await withArtboardPage(browser, { html: round1.html, size }, async (p) => {
			const leftOf = (sel: string) =>
				p.locator(sel).evaluate((el) => Math.round(el.getBoundingClientRect().left));
			expect(await leftOf('#entry-tiles')).toBeGreaterThanOrEqual(20);
			expect(await leftOf('#quiet-status')).toBeGreaterThanOrEqual(20);
		});
	} finally {
		await browser.close();
	}
}, 60_000);
