import { join } from 'node:path';
import { mkdir } from 'node:fs/promises';
import { expect, test, type Page } from '../../../../test/support/browserTest';
import { chooseTheme } from '../../../../test/support/chooseTheme';
import { moduleStatusProjectionFixture } from '../../../../test/support/moduleStatusProjectionFixture';
import { buildHomeLiveOverview } from '../../../reports/src/lib/projects-sessions/hub-home/homeLiveOverview';
import {
	buildHomeSnapshot,
	noProviders
} from '../../../reports/src/lib/projects-sessions/hub-home/homeTrackerProjection';
import { boardClock, boardSample } from './hub-home-board-fixture';
import { hubHomeFixture } from './hub-home-fixture';
import { linkedComputersFixture } from './linked-computers-fixture';
import { recordModuleScreenshot } from './hub-module-progress-capture';

const viewports = [
	{ id: 'laptop', width: 1440, height: 900, theme: 'dark' },
	{ id: 'tablet', width: 834, height: 1194, theme: 'dark' },
	{ id: 'phone', width: 390, height: 844, theme: 'light' }
] as const;

for (const viewport of viewports) {
	test(`shows module progress from the linked computer at ${viewport.id} width`, async ({
		page
	}) => {
		await page.setViewportSize(viewport);
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await chooseTheme(page, viewport.theme);
		await progressHome(page, true);
		await page.getByText('Module progress', { exact: true }).click();
		const harness = page.getByRole('region', { name: 'Harness', exact: true });
		const harbor = page.getByRole('region', { name: 'Harbor', exact: true });
		await expect(harness).toContainText('2,543 written · 50 reviewed · 37 missing');
		await expect(harness).toContainText('818 built · 747 landed on main');
		await expect(harness).toContainText('dcnuc3 57/h');
		await expect(harness).toContainText('30.9 h');
		await expect(harbor).toContainText('10 parent modules awaiting breakdown');
		await expect(harbor).toContainText('Unknown queued');
		await expect(harbor).toContainText('Device data unavailable');
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
			viewport.width
		);
		await recordModuleScreenshot(page, viewport.id);
	});

	test(`shows unavailable module progress at ${viewport.id} width`, async ({ page }) => {
		await page.setViewportSize(viewport);
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await chooseTheme(page, viewport.theme);
		await progressHome(page, false);
		await page.getByText('Module progress', { exact: true }).click();
		await expect(page.getByText('Waiting for module data from a linked computer.')).toBeVisible();
		await recordModuleScreenshot(page, viewport.id, 'unavailable');
	});
}

test('records the module progress walkthrough', async ({ browser, browserErrors, baseURL }) => {
	test.setTimeout(60000);
	const artifacts = process.env.HEADLESS_RUN_ARTIFACTS;
	test.skip(!artifacts || process.env.HARNESS_MODULE_STATUS_VIDEO !== '1');
	const context = await browser.newContext({
		baseURL,
		viewport: viewports[0],
		recordVideo: { dir: artifacts!, size: viewports[0] }
	});
	browserErrors.watch(context);
	let page: Page | undefined;
	try {
		page = await context.newPage();
		await chooseTheme(page, 'dark');
		await progressHome(page, true);
		await page.getByText('Module progress', { exact: true }).click();
		await expect(page.getByRole('region', { name: 'Harbor', exact: true })).toBeVisible();
		await page.waitForTimeout(11000);
		await page.setViewportSize(viewports[2]);
		await page.waitForTimeout(5500);
		await page.getByText('Scoped ETA', { exact: true }).evaluate((label) => {
			label.scrollIntoView({ block: 'center' });
		});
		await page.waitForTimeout(5500);
	} finally {
		await context.close();
	}
	await mkdir(artifacts!, { recursive: true });
	await page?.video()?.saveAs(join(artifacts!, 'feature-delivery.webm'));
});

async function progressHome(page: Page, linked: boolean) {
	await hubHomeFixture(page, 'default');
	await page.route('**/api/hub-home', (route) =>
		route.fulfill({ json: { granted: false, snapshot: null } })
	);
	const sources = boardSample();
	const liveOverview = buildHomeLiveOverview(sources, boardClock);
	const snapshot = buildHomeSnapshot(sources, noProviders, boardClock);
	if (linked)
		liveOverview.moduleStatus = moduleStatusProjectionFixture(new Date(boardClock).toISOString());
	await linkedComputersFixture(page, { ...snapshot, liveOverview });
	await page.goto('/');
	// Keep the capture visibly marked as the existing synthetic linked-Mac fixture.
	await page.locator('main[data-harness-component="hub-home"]').evaluate((main) => {
		const badge = document.createElement('strong');
		badge.textContent = 'MOCK';
		badge.style.cssText =
			'display:inline-block;margin-block:8px;padding:4px 8px;border:1px solid currentColor';
		main.insertBefore(badge, main.firstChild);
	});
}
