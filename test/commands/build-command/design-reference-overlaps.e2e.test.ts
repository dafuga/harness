import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { defectFailure } from '../../../src/commands/development-tooling/build-command/designReferenceDefects';
import {
	coveredTexts,
	spilledTexts
} from '../../../src/commands/development-tooling/build-command/designReferenceOverlaps';
import { withArtboardPage } from '../../../src/commands/development-tooling/build-command/designReferenceRender';
import { assembleSectionArtboard } from '../../../src/commands/development-tooling/build-command/designSectionSplit';
import { artboardSource } from '../../../src/services/planning-collaboration/design-canvas-service/artboardSource';
import { loadChromium } from '../../../src/services/planning-collaboration/design-canvas-service/loadChromium';

const fixtureDir = join(
	process.cwd(),
	'test/commands/build-command/fixtures/design-overlap-zwjr6s'
);

const falsePositiveCases = [
	{
		name: 'NewProjectDialog tablet (modal dialog input over dimmed host-page text)',
		file: 'new-project-dialog-tablet.html',
		size: { width: 820, height: 1180 }
	},
	{
		name: 'ThreadPage desktop (visually hidden sr-only label behind textarea)',
		file: 'thread-page-desktop.html',
		size: { width: 1440, height: 900 }
	},
	{
		name: 'HubBrowserViewerDialog desktop (dialog card over dimmed host-page tiles)',
		file: 'hub-browser-viewer-dialog-desktop.html',
		size: { width: 1440, height: 900 }
	},
	{
		name: 'HubNewReminderDialog desktop (dialog inputs over dimmed host-page rows)',
		file: 'hub-new-reminder-dialog-desktop.html',
		size: { width: 1440, height: 900 }
	},
	{
		name: 'RevisionPickerDialog tablet (dialog list rows and chips over dimmed host-page nav/rows)',
		file: 'revision-picker-dialog-tablet.html',
		size: { width: 820, height: 1180 }
	}
];

test('coveredTexts and defectFailure ignore modal backdrops, dialog children over host text, and sr-only labels', async () => {
	const browser = await (await loadChromium(process.cwd())).launch();
	try {
		for (const item of falsePositiveCases) {
			const html = readFileSync(join(fixtureDir, item.file), 'utf8');
			await withArtboardPage(browser, { html, size: item.size }, async (page) => {
				expect(await coveredTexts(page), item.name).toEqual([]);
				expect(await defectFailure(page), item.name).toBeUndefined();
			});
		}
	} finally {
		await browser.close();
	}
}, 90_000);

test('coveredTexts still catches real in-dialog and visible page overlaps while spilledTexts ignores sr-only', async () => {
	const dialogHtml = readFileSync(join(fixtureDir, 'new-project-dialog-tablet.html'), 'utf8');
	const threadHtml = readFileSync(join(fixtureDir, 'thread-page-desktop.html'), 'utf8');
	const browser = await (await loadChromium(process.cwd())).launch();
	try {
		const brokenDialog = dialogHtml.replace(
			'<h2 id="np-title">New project</h2>',
			'<div style="position:relative"><h2 id="np-title">New project</h2><span style="position:absolute;inset:0;background:#fff;padding:2px">Clashing badge</span></div>'
		);
		await withArtboardPage(
			browser,
			{ html: brokenDialog, size: { width: 820, height: 1180 } },
			async (page) => {
				const hits = await coveredTexts(page);
				expect(
					hits.some(([under, over]) => /New project/i.test(under) && /Clashing/i.test(over))
				).toBe(true);
			}
		);

		const brokenPage = threadHtml.replace(
			'<h1>Thread with Atlas</h1>',
			'<div style="position:relative"><h1>Thread with Atlas</h1><span style="position:absolute;inset:0;background:#fff;padding:2px">Clashing pill</span></div>'
		);
		await withArtboardPage(
			browser,
			{ html: brokenPage, size: { width: 1440, height: 900 } },
			async (page) => {
				const hits = await coveredTexts(page);
				expect(
					hits.some(([under, over]) => /Thread with Atlas/i.test(under) && /Clashing/i.test(over))
				).toBe(true);
			}
		);

		const srOnlySpillHtml = `<!doctype html><html><body style="margin:0;padding:24px;font:16px/1.4 sans-serif">
			<label style="position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);background:#fff;border:1px solid #000">Screen reader only label</label>
			<div style="width:120px;height:8px;border:1px solid #000;background:#fff">\n  \t\n\u00a0</div>
			<div style="width:120px;height:8px;border:1px solid #000;background:#fff">\\n</div>
			<div style="width:120px;height:8px;border:1px solid #000;background:#fff">\\n \\t\\r\u200b</div>
			<div style="width:120px;height:12px;border:1px solid #000;background:#fff">Visible text spilling out</div>
		</body></html>`;
		await withArtboardPage(
			browser,
			{ html: srOnlySpillHtml, size: { width: 400, height: 200 } },
			async (page) => {
				const spills = await spilledTexts(page);
				expect(spills).toHaveLength(1);
				expect(spills.some(([text]) => /Screen reader only/i.test(text))).toBe(false);
				expect(spills.some(([text]) => /Visible text spilling/i.test(text))).toBe(true);
			}
		);
	} finally {
		await browser.close();
	}
}, 90_000);

test('assembleSectionArtboard unescapes double-escaped model css and html while preserving normal literals', async () => {
	const browser = await (await loadChromium(process.cwd())).launch();
	try {
		const doubleEscapedCss =
			'.scrim {\\n  position: fixed;\\n  inset: 0;\\n  padding: 16px;\\n  background: #f2efe3;\\n}\\n' +
			'.hx-modal {\\n  padding: 14px;\\n  border: 1px solid #cfd6e0;\\n  border-radius: 16px;\\n  background: #fafcfe;\\n}';
		const doubleEscapedHtml =
			'<div class=\\"scrim\\" data-kind=\\"dialog\\">\\n' +
			'  <section class=\\"hx-modal\\" role=\\"dialog\\">\\n' +
			'    <h2>Birch specs overview</h2>\\n' +
			'    <p>Browser viewer · Read-only</p>\\n' +
			'  </section>\\n' +
			'</div>\n';
		const assembled = assembleSectionArtboard(
			{ title: 'HubBrowserViewerDialog: phone', pageClass: 'hx-page', sharedCss: '' },
			[
				{
					id: 'host',
					css: '.host-card{width:140px;height:20px;border:1px solid #ccc;background:#fff}',
					html: '<div class="host-card"></div>'
				},
				{ id: 'dialog', css: doubleEscapedCss, html: doubleEscapedHtml }
			],
			{ size: { width: 390, height: 844 }, hasSharedShell: false }
		);
		expect(assembled.html).not.toContain('\\"scrim\\"');
		expect(assembled.html).not.toContain('>\\n');
		await withArtboardPage(
			browser,
			{ html: assembled.html, size: { width: 390, height: 844 } },
			async (page) => {
				expect(await spilledTexts(page)).toEqual([]);
				expect(await defectFailure(page)).toBeUndefined();
			}
		);

		const normalLiteral = assembleSectionArtboard(
			{ title: 'Normal: phone', pageClass: 'hx-page', sharedCss: '' },
			[
				{
					id: 'note',
					css: '.note::before { content: \'\\2022\'; } .note::after { content: "\\n"; }',
					html: '<p class="note">Use \\n for newline</p><img src="data:image/svg+xml,%3Csvg%3E%3C/svg%3E" alt="" />'
				}
			],
			{ size: { width: 390, height: 844 }, hasSharedShell: false }
		);
		expect(normalLiteral.html).toContain('Use \\n for newline');
		expect(normalLiteral.html).toContain("content: '\\2022'");
		expect(normalLiteral.html).toContain('content: "\\n"');
		expect(normalLiteral.html).toContain('data:image/svg+xml,%3Csvg%3E%3C/svg%3E');
	} finally {
		await browser.close();
	}
}, 90_000);

test('assembleSectionArtboard prevents literal \\n with normal quotes from leaking into rendered DOM or spilling', async () => {
	const browser = await (await loadChromium(process.cwd())).launch();
	try {
		const partiallyEscaped = assembleSectionArtboard(
			{
				title: 'GameMechanicsPage: desktop',
				pageClass: 'gm-page',
				sharedCss:
					'.gm-box {\\n  width: 120px;\\n  height: 24px;\\n  border: 1px solid #000;\\n  background: #fff;\\n}'
			},
			[{ id: 'controls', css: '', html: '<div class="gm-box">\\n  <span>Jump</span>\\n</div>\\n' }],
			{ size: { width: 400, height: 200 }, hasSharedShell: false }
		);
		await withArtboardPage(
			browser,
			{ html: partiallyEscaped.html, size: { width: 400, height: 200 } },
			async (page) => {
				const renderedText = await page.evaluate(() => globalThis.document.body.innerText);
				expect(renderedText).not.toContain('\\n');
				expect(await spilledTexts(page)).toEqual([]);
				expect(await defectFailure(page)).toBeUndefined();
			}
		);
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
}, 90_000);
