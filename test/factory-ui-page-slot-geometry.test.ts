import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';
import type { Browser } from '@playwright/test';
import { loadChromium } from '../src/services/planning-collaboration/design-canvas-service/loadChromium';
import { PAGE_SLOT_LAYOUT_CSS } from '../src/commands/development-tooling/factory-command/factoryUiPageSlot';

let browser: Browser;
beforeAll(async () => {
	browser = await (await loadChromium(process.cwd())).launch();
});
afterAll(async () => browser?.close());

test('page slot starts top-left with exact HubPagesShell content padding at all 3 viewports under real Hub CSS', async () => {
	const page = await browser.newPage();
	try {
		const realHubCss = [
			'packages/reports/src/lib/styles/app-tokens.css',
			'packages/reports/src/lib/styles/app-theme-light.css',
			'packages/reports/src/lib/styles/hub-home/base.css',
			'packages/reports/src/lib/styles/hub-home/personal-shell.css',
			'packages/reports/src/lib/styles/hub-home/personal-workspace.css',
			'packages/hub/src/lib/styles/home.css'
		]
			.map((p) => readFileSync(join(process.cwd(), p), 'utf8'))
			.join('\n');
		const html = `<!doctype html><html lang="en" data-theme="light" class="home-scheme"><head><style>${realHubCss}\n${PAGE_SLOT_LAYOUT_CSS}
			main[data-part="HubHomePage"]{margin:0;padding:0;width:100%;display:flex;flex-direction:column;gap:24px}
			h1{margin:0;font:700 28px/1.2 system-ui}
		</style></head><body class="home-page hh-home" data-hub-page><div class="hs-content" data-page-slot style="visibility:visible"><main data-part="HubHomePage"><h1>Home</h1></main></div></body></html>`;
		await page.setContent(html);

		const cases = [
			{ width: 1440, height: 900, expectedLeft: 52, expectedTop: 44, expectedRight: 1388 },
			{ width: 768, height: 1024, expectedLeft: 28, expectedTop: 32, expectedRight: 740 },
			{ width: 390, height: 844, expectedLeft: 16, expectedTop: 24, expectedRight: 374 }
		] as const;

		for (const c of cases) {
			await page.setViewportSize({ width: c.width, height: c.height });
			const rect = await page.evaluate(() => {
				const el = document.querySelector('main[data-part="HubHomePage"]')!;
				const r = el.getBoundingClientRect();
				return {
					left: Math.round(r.left),
					top: Math.round(r.top),
					right: Math.round(r.right)
				};
			});
			expect(rect, `${c.width}x${c.height}`).toEqual({
				left: c.expectedLeft,
				top: c.expectedTop,
				right: c.expectedRight
			});
		}
	} finally {
		await page.close();
	}
});

test('standalone component without data-hub-page / data-page-slot stays unchanged', async () => {
	const page = await browser.newPage();
	try {
		const html = `<!doctype html><html><head><style>
			body{margin:0;padding:0}
			article[data-part="TaskCard"]{margin:0;padding:16px;width:100%;box-sizing:border-box}
		</style></head><body class="home-page hh-home"><article data-part="TaskCard"><h2>Task</h2></article></body></html>`;
		await page.setContent(html);
		await page.setViewportSize({ width: 1440, height: 900 });
		const rect = await page.evaluate(() => {
			const el = document.querySelector('article[data-part="TaskCard"]')!;
			const r = el.getBoundingClientRect();
			return { left: Math.round(r.left), top: Math.round(r.top), width: Math.round(r.width) };
		});
		expect(rect).toEqual({ left: 0, top: 0, width: 1440 });
	} finally {
		await page.close();
	}
});
