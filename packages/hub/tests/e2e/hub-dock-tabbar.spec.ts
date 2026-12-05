import { mkdirSync } from 'node:fs';
import { expect, test, type Page } from '../../../../test/support/browserTest';
import { chooseTheme } from '../../../../test/support/chooseTheme';
import { PersonalMockStore } from '../../src/lib/projects-sessions/personalMockStore';
import { hubHomeFixture } from './hub-home-fixture';

test.setTimeout(60_000);

async function phoneHome(page: Page, scheme: 'light' | 'dark') {
	await page.setViewportSize({ width: 390, height: 844 });
	await chooseTheme(page, scheme);
	await hubHomeFixture(page, 'default');
	const store = new PersonalMockStore();
	await page.route('**/api/hub-personal', (route) => route.fulfill({ json: store.snapshot() }));
	await page.goto('/');
	await expect(page.locator('.hs-tabbar')).toBeVisible({ timeout: 15_000 });
	await expect(page.locator('.hd-launch')).toBeVisible();
}

const boxOf = async (page: Page, selector: string) => (await page.locator(selector).boundingBox())!;

for (const scheme of ['light', 'dark'] as const) {
	test(`phone Home keeps the agents dock above the tab bar (${scheme})`, async ({ page }) => {
		await phoneHome(page, scheme);
		const bar = await boxOf(page, '.hd-bar');
		const tabs = await boxOf(page, '.hs-tabbar');
		expect(bar.y + bar.height).toBeLessThanOrEqual(tabs.y + 0.5);

		// Scrolled to the end, the last of the page stays clear of the dock.
		await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
		const content = await boxOf(page, '.hs-content');
		expect(content.y + content.height).toBeLessThanOrEqual((await boxOf(page, '.hd-bar')).y + 0.5);

		if (process.env.TAKE_SCREENSHOT === 'true') {
			const dir = process.env.SCREENSHOT_DIR ?? 'test-results/dock-tabbar';
			mkdirSync(dir, { recursive: true });
			await page.screenshot({ path: `${dir}/phone-home-${scheme}.png` });
		}
		await page.locator('.hd-launch').click({ timeout: 5_000 });
		await expect(page.locator('dialog.hd-panel')).toBeVisible();
	});
}
