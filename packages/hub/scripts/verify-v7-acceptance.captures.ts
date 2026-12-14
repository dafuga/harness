import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { BrowserContext, Page } from '@playwright/test';
import type { AcceptanceFailure, DeployPageSpec } from './verify-v7-acceptance.helpers';
import { waitForPageImages } from './verify-v7-acceptance.layout';
import { VIEWPORTS, type ShotRecord } from './verify-v7-acceptance.types';

const EXTRA_DETAIL_ROUTES: ReadonlyArray<{ name: string; label: string; route: string; requiredPage: string }> = [
	{
		name: 'ProjectPageDetail',
		label: 'ProjectPageDetail (HubHomePage)',
		route: '/preview/projects/reports-portal/parts/pages/HubHomePage',
		requiredPage: 'ProjectPageDetail'
	},
	{
		name: 'ProjectComponentDetail-with-gallery',
		label: 'ProjectComponentDetail (AgentCard)',
		route: '/preview/projects/reports-portal/parts/components/AgentCard',
		requiredPage: 'ProjectComponentDetail'
	},
	{
		name: 'ProjectComponentDetail-with-missing',
		label: 'ProjectComponentDetail (TaskCard)',
		route: '/preview/projects/reports-portal/parts/components/TaskCard',
		requiredPage: 'ProjectComponentDetail'
	},
	{
		name: 'ProjectFactoryDetail-with-preview',
		label: 'ProjectFactoryDetail (BuildFactory)',
		route: '/preview/projects/reports-portal/parts/factories/BuildFactory',
		requiredPage: 'ProjectFactoryDetail'
	},
	{
		name: 'ProjectFactoryDetail-no-preview',
		label: 'ProjectFactoryDetail (ReadTasks)',
		route: '/preview/projects/reports-portal/parts/factories/ReadTasks',
		requiredPage: 'ProjectFactoryDetail'
	}
];

export async function renderContactSheets(
	context: BrowserContext,
	picturesDir: string,
	shotsByWidth: Map<number, ShotRecord[]>,
	releaseTitle = 'Hub v8'
): Promise<string[]> {
	const sheets: string[] = [];
	const page = await context.newPage();
	try {
		for (const [width, items] of shotsByWidth.entries()) {
			if (!items.length) continue;
			const cols = width <= 390 ? 4 : 3;
			const tileW = width <= 390 ? 280 : 440;
			const tilesHtml = items
				.map(({ label, file }) => {
					const b64 = readFileSync(file).toString('base64');
					return `<figure style="margin:0;background:#fff;border:1px solid #d5d0c0;border-radius:10px;overflow:hidden;display:flex;flex-direction:column"><figcaption style="padding:8px 10px;font:600 13px/1.2 system-ui,sans-serif;background:#f7f4eb;border-bottom:1px solid #e3decb;color:#162432">${label}</figcaption><img src="data:image/png;base64,${b64}" style="width:100%;height:auto;display:block"/></figure>`;
				})
				.join('');
			const sheetW = cols * tileW + (cols + 1) * 16;
			await page.setViewportSize({ width: sheetW, height: 900 });
			await page.setContent(
				`<!doctype html><html><body style="margin:0;padding:16px;background:#ece7d8;font-family:system-ui,sans-serif"><h1 style="margin:0 0 12px;font-size:18px;color:#162432">${releaseTitle} Assembled Contact Sheet — ${width}px (${items.length} views)</h1><div style="display:grid;grid-template-columns:repeat(${cols},${tileW}px);gap:16px;align-items:start">${tilesHtml}</div></body></html>`,
				{ waitUntil: 'load' }
			);
			const outPath = join(picturesDir, `contact-sheet-${width}.png`);
			await page.screenshot({ path: outPath, fullPage: true, animations: 'disabled' });
			sheets.push(outPath);
		}
	} finally {
		await page.close();
	}
	return sheets;
}

export async function capturePhoneMoreOpen(
	page: Page,
	picturesDir: string,
	shotsByWidth: Map<number, ShotRecord[]>
): Promise<void> {
	await page.setViewportSize({ width: 390, height: 844 });
	const moreVisible = await page
		.locator('nav.more-menu, [aria-label="More pages"]')
		.first()
		.isVisible()
		.catch(() => false);
	if (!moreVisible) {
		const moreBtn = page.locator('#nav-more, nav.tabbar button:has-text("More")').first();
		if (await moreBtn.isVisible().catch(() => false)) await moreBtn.click();
		await page.waitForTimeout(150);
	}
	const moreFile = join(picturesDir, 'Phone-More-Open-390.png');
	await page.screenshot({ path: moreFile, animations: 'disabled' });
	shotsByWidth.get(390)!.push({ label: 'Phone More open (390px)', file: moreFile });
}

export async function crawlDiscoveredLinks(
	page: Page,
	baseUrl: string,
	crawledLinks: ReadonlySet<string>
): Promise<AcceptanceFailure[]> {
	const failures: AcceptanceFailure[] = [];
	const linkErrors: string[] = [];
	const onErr = (e: Error) => linkErrors.push(String(e));
	page.on('pageerror', onErr);
	try {
		for (const targetPath of crawledLinks) {
			linkErrors.length = 0;
			const resp = await page.goto(`${baseUrl}${targetPath}`, { waitUntil: 'domcontentloaded', timeout: 15000 });
			await page
				.locator('[data-v7-page], [data-coming-soon="true"]')
				.first()
				.waitFor({ state: 'visible', timeout: 5000 })
				.catch(() => {});
			const status = resp?.status() ?? 0;
			const hasValidSurface = (await page.locator('[data-v7-page], [data-coming-soon="true"]').count()) > 0;
			if (status >= 400 || linkErrors.length > 0 || !hasValidSurface) {
				failures.push({
					check: 'link-crawl',
					route: targetPath,
					owner: 'hub-neon-builder',
					detail: `Crawled link ${targetPath} failed (status=${status}, validSurface=${hasValidSurface}, pageErrors=${linkErrors.join('; ')})`
				});
			}
		}
	} finally {
		page.off('pageerror', onErr);
	}
	return failures;
}

export async function captureExtraDetailRoutes(
	page: Page,
	baseUrl: string,
	deploySpecs: readonly DeployPageSpec[],
	picturesDir: string,
	shotsByWidth: Map<number, ShotRecord[]>
): Promise<AcceptanceFailure[]> {
	const failures: AcceptanceFailure[] = [];
	const readySet = new Set(deploySpecs.filter((s) => s.dataMode !== 'coming-soon').map((s) => s.page));
	for (const item of EXTRA_DETAIL_ROUTES) {
		if (!readySet.has(item.requiredPage)) continue;
		await page.goto(`${baseUrl}${item.route}`, { waitUntil: 'domcontentloaded', timeout: 15000 });
		await page.waitForTimeout(450);
		await waitForPageImages(page);
		if (item.name === 'ProjectComponentDetail-with-gallery' && (await page.locator('main img').count()) === 0) {
			failures.push({
				check: 'component-gallery-present',
				route: item.route,
				owner: 'hub-neon-builder',
				detail: `${item.label} rendered 0 gallery images (expected real TestFactory captures)`
			});
		}
		for (const vp of VIEWPORTS) {
			await page.setViewportSize({ width: vp.width, height: vp.height });
			await page.waitForTimeout(150);
			const file = join(picturesDir, `${item.name}-${vp.width}.png`);
			await page.screenshot({ path: file, animations: 'disabled' });
			shotsByWidth.get(vp.width)!.push({ label: `${item.label} ${vp.width}px`, file });
		}
	}
	return failures;
}

export async function captureFeedbackWidgetStates(
	page: Page,
	baseUrl: string,
	picturesDir: string,
	shotsByWidth: Map<number, ShotRecord[]>
): Promise<void> {
	await page.goto(`${baseUrl}/preview/home`, { waitUntil: 'domcontentloaded', timeout: 15000 });
	await page.waitForTimeout(400);
	const fbTrigger = page.locator('.v7-topbar-feedback button, button:has-text("Feedback")').first();
	if ((await fbTrigger.count()) === 0 || !(await fbTrigger.isVisible().catch(() => false))) return;
	for (const vp of VIEWPORTS) {
		await page.setViewportSize({ width: vp.width, height: vp.height });
		await page.goto(`${baseUrl}/preview/home`, { waitUntil: 'domcontentloaded', timeout: 15000 });
		await page.waitForTimeout(350);
		await page.locator('.v7-topbar-feedback button, button:has-text("Feedback")').first().click({ force: true });
		await page.waitForTimeout(450);
		const openFile = join(picturesDir, `FeedbackWidget-open-${vp.width}.png`);
		await page.screenshot({ path: openFile, animations: 'disabled' });
		shotsByWidth.get(vp.width)!.push({ label: `FeedbackWidget open ${vp.width}px`, file: openFile });
		const noteInput = page.locator('textarea#feedback-note, textarea').first();
		if ((await noteInput.count()) > 0 && (await noteInput.isVisible().catch(() => false))) {
			await noteInput.fill('Sample feedback note for preview verification.');
			await page.waitForTimeout(120);
		}
		const sendBtn = page.locator('button.btn-send, button:has-text("Send feedback")').first();
		if ((await sendBtn.count()) > 0 && (await sendBtn.isVisible().catch(() => false)) && (await sendBtn.isEnabled().catch(() => false))) {
			await sendBtn.click();
			await page.waitForTimeout(250);
		}
		const afterFile = join(picturesDir, `FeedbackWidget-after-send-${vp.width}.png`);
		await page.screenshot({ path: afterFile, animations: 'disabled' });
		shotsByWidth.get(vp.width)!.push({ label: `FeedbackWidget after-send ${vp.width}px`, file: afterFile });
	}
}
