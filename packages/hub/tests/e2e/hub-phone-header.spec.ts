import { expect, test } from '../../../../test/support/browserTest';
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
