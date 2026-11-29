import { expect, test } from './support/browserTest';

test('delivered-features page loads', async ({ page }) => {
	await page.goto('/delivered-features');
	await expect(page.locator('[data-harness-view="delivered-features"]')).toBeVisible();
});
