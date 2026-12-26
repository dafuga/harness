import { expect, test, type Page } from '../../../../test/support/browserTest';
import { PersonalMockStore } from '../../src/lib/projects-sessions/personalMockStore';
import { hubHomeFixture } from './hub-home-fixture';

for (const [width, height] of [
	[390, 844],
	[834, 1112],
	[1440, 900]
]) {
	test('Profile stays in the shared workspace at ' + width, async ({ page }) => {
		await page.setViewportSize({ width, height });
		await hubHomeFixture(page, 'default');
		await page.goto('/projects');
		const profile = page.getByRole('button', { name: 'Daniel, profile', exact: true });
		await expect(profile).toBeInViewport({ ratio: 1 });
		await expect(page.getByRole('heading', { name: 'Projects', exact: true })).toBeVisible();
		await expect(page.locator('.hub-page .topbar')).toHaveCount(0);
		await profile.click();
		const dialog = page.getByRole('dialog', { name: 'Profile' });
		await expect(dialog).toBeVisible();
		await expect(dialog.getByRole('link')).toHaveCount(0);
		await expect(dialog.getByRole('button', { name: 'Log out', exact: true })).toBeVisible();
		expect(
			await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
		).toBeLessThanOrEqual(1);
		await page.keyboard.press('Escape');
		await expect(dialog).toBeHidden();
		await expect(profile).toBeFocused();
		await expect(page).toHaveURL(/\/projects$/);
	});
}

async function countHeadOverlaps(page: Page): Promise<number> {
	return page.evaluate(() => {
		const head = document.querySelector('.hs-page-head');
		if (!head) throw new Error('Missing phone header');
		const els = [
			...head.querySelectorAll('button, a, input, [role="status"], .hs-page-title, .hs-phone-title')
		].filter((el) => {
			const r = el.getBoundingClientRect();
			return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
		});
		let hits = 0;
		for (let i = 0; i < els.length; i++) {
			for (let j = i + 1; j < els.length; j++) {
				if (els[i].contains(els[j]) || els[j].contains(els[i])) continue;
				const a = els[i].getBoundingClientRect();
				const b = els[j].getBoundingClientRect();
				if (
					Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
					Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1
				) {
					hits++;
				}
			}
		}
		return hits;
	});
}

for (const [width, height] of [
	[390, 844],
	[320, 700]
]) {
	test(`phone Tasks detail clears the floating chat button and tab bar at ${width}`, async ({
		page
	}, testInfo) => {
		await page.setViewportSize({ width, height });
		await hubHomeFixture(page, 'default');
		const store = new PersonalMockStore();
		await page.route('**/api/hub-personal', (r) => r.fulfill({ json: store.snapshot() }));
		await page.goto('/tasks');
		const card = page.locator('.opus-tasks .tc:visible').first();
		await expect(card).toBeVisible({ timeout: 20_000 });
		expect(await countHeadOverlaps(page)).toBe(0);
		expect(
			await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
		).toBeLessThanOrEqual(1);
		const actions = page.locator('.oh-actions');
		await expect(actions).toBeVisible();
		await page.screenshot({ path: testInfo.outputPath(`tasks-header-${width}.png`) });
		await card.click();
		const panel = page.locator('.hx-detail-panel');
		await expect(panel).toBeVisible();
		await expect(actions).toBeHidden();
		await panel.getByPlaceholder('Reply to task').fill('Sounds good');
		const send = panel.getByRole('button', { name: 'Send', exact: true });
		await expect(send).toBeVisible();
		await expect(send).toBeInViewport({ ratio: 1 });
		const box = (await send.boundingBox())!;
		const hitSend = await page.evaluate(
			({ x, y }) => Boolean(document.elementFromPoint(x, y)?.closest('.duet-composer-send')),
			{ x: box.x + box.width / 2, y: box.y + box.height / 2 }
		);
		expect(hitSend).toBe(true);
		await page.screenshot({ path: testInfo.outputPath(`tasks-detail-${width}.png`) });
		await panel.getByRole('button', { name: 'Back to tasks' }).click();
		await expect(panel).toBeHidden();
		await expect(actions).toBeVisible();
	});
}
