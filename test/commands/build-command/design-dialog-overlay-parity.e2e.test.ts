import { expect, test } from 'vitest';
import { crossSizeContentProblems } from '../../../src/commands/development-tooling/build-command/designCrossSizeCheck';
import { withArtboardPage } from '../../../src/commands/development-tooling/build-command/designReferenceRender';
import {
	assembleSectionArtboard,
	extractDesignSections,
	matchFailingSectionIds
} from '../../../src/commands/development-tooling/build-command/designSectionSplit';
import { findContentParityExtras } from '../../../src/commands/development-tooling/build-command/designSelfCheckContent';
import { findCards } from '../../../src/commands/development-tooling/build-command/designSelfCheckDefects';
import type { BoardSnapshot } from '../../../src/commands/development-tooling/build-command/designSelfCheckDefects.types';
import { productRuleProblems } from '../../../src/commands/development-tooling/build-command/designShellAndRuleChecks';
import { loadChromium } from '../../../src/services/planning-collaboration/design-canvas-service/loadChromium';

const boardSizes: Record<string, { width: number; height: number }> = {
	Phone: { width: 390, height: 844 },
	Tablet: { width: 834, height: 1194 },
	Desktop: { width: 1440, height: 900 }
};

const baseBoard = (artboard: string, overrides: Partial<BoardSnapshot> = {}): BoardSnapshot => ({
	artboard,
	...(boardSizes[artboard] ?? boardSizes.Desktop),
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
	bodyText: '',
	...overrides
});

test('assembleSectionArtboard wraps overlay targets in one [role=dialog] with --hx-* tokens and extractDesignSections unwraps .scrim > .dialog', async () => {
	const assembled = assembleSectionArtboard(
		{ title: 'HubAddSessionDialog: desktop', pageClass: 'had-dialog', sharedCss: '' },
		[
			{
				id: 'header',
				css: '.had-hdr{display:flex;justify-content:space-between;align-items:center}',
				html: '<div class="scrim"><div class="modal" role="dialog"><header class="had-hdr"><h1>Add session</h1><button type="button">Close</button></header></div></div>'
			},
			{
				id: 'fields',
				css: '.had-fields{display:grid;gap:12px}',
				html: '<div class="sheet" role="dialog"><div class="had-fields"><div class="row"><strong>Studio Mac</strong></div><div class="row"><strong>Atlas Node</strong></div></div></div>'
			},
			{
				id: 'actions',
				css: '.had-act{display:flex;justify-content:flex-end;gap:12px}.pri{background:var(--hx-color-primary);color:var(--hx-color-primary-contrast);min-height:44px}',
				html: '<footer class="had-act"><button type="button">Cancel</button><button type="button" class="pri">Start session</button></footer>'
			}
		],
		{ size: { width: 1440, height: 900 }, hasSharedShell: false }
	);

	const browser = await (await loadChromium(process.cwd())).launch();
	try {
		await withArtboardPage(
			browser,
			{ html: assembled.html, size: { width: 1440, height: 900 }, theme: 'light' },
			async (page) => {
				const info = await page.evaluate(() => {
					const dialogs = [...globalThis.document.querySelectorAll('[role="dialog"]')];
					const rect = dialogs[0]?.getBoundingClientRect();
					const text = dialogs[0]?.textContent ?? '';
					const primary = globalThis
						.getComputedStyle(globalThis.document.documentElement)
						.getPropertyValue('--hx-color-primary')
						.trim();
					return { count: dialogs.length, height: rect?.height ?? 0, text, primary };
				});
				expect(info.count).toBe(1);
				expect(info.text).toContain('Add session');
				expect(info.text).toContain('Studio Mac');
				expect(info.text).toContain('Start session');
				expect(info.height).toBeGreaterThanOrEqual(160);
				expect(info.primary).not.toBe('');
			}
		);
	} finally {
		await browser.close();
	}

	const unmarked = assembled.html.replace(/<!--\s*harness-section:(?:start|end):[\w-]+\s*-->/g, '');
	const extracted = extractDesignSections(unmarked);
	expect(extracted?.pageClass).toBe('had-dialog');
	expect(extracted?.sections).toHaveLength(3);
}, 60_000);

test('findCards reads aria-label, status parity matches quiet status classes, and cardParity avoids empty "" list noise', async () => {
	const browser = await (await loadChromium(process.cwd())).launch();
	try {
		const html =
			'<!doctype html><html><body><div class="vp"><header><h1>Vault entries</h1></header>' +
			'<section aria-label="Vault entries"><div class="row"><strong>Atlas SSH</strong></div><div class="row"><strong>Birch API</strong></div></section>' +
			'<footer class="vault-status-footer"><p class="vault-status-line">Vault unlocked · Synced 2 minutes ago</p></footer></div></body></html>';
		await withArtboardPage(browser, { html, size: { width: 834, height: 1194 } }, async (page) => {
			const cards = await findCards(page);
			expect(cards[0]?.title).toBe('Vault entries');
			const extras = await findContentParityExtras(page);
			expect(extras.statusBlocks).toHaveLength(1);
			const desk = baseBoard('Desktop', {
				statusBlocks: [{ text: 'Vault unlocked', top: 500, bottom: 520 }]
			});
			const tab = baseBoard('Tablet', { statusBlocks: extras.statusBlocks });
			expect(productRuleProblems([desk, tab], false)).toEqual([]);
		});
	} finally {
		await browser.close();
	}

	const dialogDesk = baseBoard('Desktop', { isOverlay: true, cards: [] });
	const dialogPhone = baseBoard('Phone', {
		isOverlay: true,
		cards: [{ title: '', rows: ['Studio Mac', 'Atlas Node'] }]
	});
	expect(crossSizeContentProblems([dialogDesk, dialogPhone])).toEqual([]);

	const listDesk = baseBoard('Desktop', {
		cards: [{ title: '', rows: ['Atlas SSH', 'Birch API', 'Cedar DB'] }]
	});
	const listTab = baseBoard('Tablet', {
		cards: [{ title: '', rows: ['Atlas SSH', 'Birch API'] }]
	});
	const problems = crossSizeContentProblems([listDesk, listTab]);
	expect(problems).toHaveLength(1);
	expect(problems[0]?.problem).not.toContain('""');
	expect(problems[0]?.problem.toLowerCase()).toContain('"cedar db"');
	expect(
		matchFailingSectionIds(
			[
				{ id: 'hdr', css: '', html: '<header><h1>Vault</h1></header>' },
				{
					id: 'grid',
					css: '',
					html: '<section><strong>Atlas SSH</strong><strong>Cedar DB</strong></section>'
				},
				{ id: 'ftr', css: '', html: '<p class="status">Synced</p>' }
			],
			problems[0].problem
		)
	).toEqual(['grid']);
}, 60_000);

test('assembleSectionArtboard locks overlay [role=dialog] to natural content height even when sharedCss sets min-height: 100vh (#1377)', async () => {
	const sections = [
		{
			id: 'hdr',
			css: '',
			html: '<header><h1>Add session</h1><button type="button">Close</button></header>'
		},
		{ id: 'body', css: '', html: '<div><label>Project</label><p>Studio Mac · Atlas</p></div>' },
		{
			id: 'ftr',
			css: '',
			html: '<footer><button type="button">Cancel</button><button type="button">Start</button></footer>'
		}
	];
	const badSharedCss =
		'.had-dialog{min-height:100vh;height:100%;justify-content:flex-end;background:var(--hx-color-background)}';
	const phone = assembleSectionArtboard(
		{ title: 'HubAddSessionDialog: phone', pageClass: 'had-dialog', sharedCss: badSharedCss },
		sections,
		{ size: { width: 390, height: 844 }, hasSharedShell: false }
	);
	const browser = await (await loadChromium(process.cwd())).launch();
	try {
		await withArtboardPage(
			browser,
			{ html: phone.html, size: { width: 390, height: 844 }, theme: 'light' },
			async (page) => {
				const rect = await page.locator('[role="dialog"]').evaluate((el) => {
					const r = el.getBoundingClientRect();
					const bg = globalThis.getComputedStyle(el).backgroundColor;
					const scrimBg = globalThis.getComputedStyle(el.parentElement!).backgroundColor;
					return { top: Math.round(r.top), height: Math.round(r.height), bg, scrimBg };
				});
				expect(rect.height).toBeLessThan(420);
				expect(rect.top).toBeGreaterThanOrEqual(400);
				expect(rect.bg).not.toBe(rect.scrimBg);
			}
		);
	} finally {
		await browser.close();
	}
}, 60_000);
