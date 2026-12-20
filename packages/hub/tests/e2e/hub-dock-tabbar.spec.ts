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
	await expect(page.locator('.hs-tabbar')).toBeVisible({ timeout: 30000 });
	await expect(page.locator('.oh-actions button')).toHaveCount(2);
	await expect(page.locator('.hd-launch').filter({ visible: true })).toHaveCount(0);
}

const boxOf = async (page: Page, selector: string) => (await page.locator(selector).boundingBox())!;

for (const scheme of ['light', 'dark'] as const) {
	test(`phone Home keeps notifications and chat above the tab bar (${scheme})`, async ({
		page
	}) => {
		await phoneHome(page, scheme);
		const bar = await boxOf(page, '.oh-actions');
		const tabs = await boxOf(page, '.hs-tabbar');
		expect(tabs).toMatchObject({ x: 12, y: 772, width: 366, height: 60 });
		expect(bar).toMatchObject({ x: 258, y: 708, width: 116, height: 52 });
		const targets = page.locator('.hs-tabbar > button, .hs-tabbar > details > summary');
		await expect(targets).toHaveCount(5);
		for (const target of await targets.all()) {
			const rect = (await target.boundingBox())!;
			expect(rect.height).toBe(48);
			expect(rect.y).toBe(tabs.y + 6);
		}
		expect(bar.y + bar.height).toBeLessThanOrEqual(tabs.y + 0.5);

		// Scrolled to the end, the last of the page stays clear of the dock.
		await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
		const content = await boxOf(page, '.hs-content > :last-child');
		expect(content.y + content.height).toBeLessThanOrEqual(
			(await boxOf(page, '.oh-actions')).y + 0.5
		);

		if (process.env.TAKE_SCREENSHOT === 'true') {
			const dir = process.env.SCREENSHOT_DIR ?? 'test-results/dock-tabbar';
			mkdirSync(dir, { recursive: true });
			await page.screenshot({ path: `${dir}/phone-home-${scheme}.png` });
		}
		await page.locator('[data-page="agents"]:visible').click();
		await expect(page.getByRole('button', { name: 'Agent conversations' })).toHaveCount(0);
		await expect(page.getByRole('button', { name: 'Add agent' })).toHaveCount(0);
		await page.getByRole('button', { name: 'Open chat with Grok Bot' }).click();
		await expect(page.locator('dialog.hd-panel')).toBeVisible();
	});
}
