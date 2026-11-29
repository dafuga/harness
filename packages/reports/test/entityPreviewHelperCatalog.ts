import type { Page } from '@playwright/test';
import { expect } from '../../../test/support/browserTest';
import { capture } from './entityPreviewPage';

/** Checks progressive rendering and full-catalog search in the large Helpers fixture. */
export async function reviewLargeHelperCatalog(
	page: Page,
	viewport: string,
	categoryStart: number
) {
	const status = page.getByRole('status').filter({ hasText: /helpers (shown|found)/ });
	await expect(status).toHaveText(/1003 of 1003 helpers (shown|found)/);
	const categoryMs = (await page.evaluate(() => performance.now())) - categoryStart;

	const cards = page.locator('.ex-index article');
	const more = page.getByRole('button', { name: 'View more Helpers' });
	await capture(page, `helpers-initial-${viewport}`, undefined, false);
	await expect(cards).toHaveCount(24);
	await expect(status).toHaveText('1003 of 1003 helpers found');
	await more.press('Enter');
	await expect(cards).toHaveCount(48);
	await expect(cards.nth(24).getByRole('link').first()).toBeFocused();
	await capture(page, `helpers-expanded-${viewport}`, undefined, false);

	const searchStart = await page.evaluate(() => performance.now());
	await page.getByRole('searchbox', { name: 'Search helpers' }).fill('generated 999');
	await expect(status).toHaveText('1 of 1003 helpers shown');
	await expect(cards).toHaveCount(1);
	await expect(more).toHaveCount(0);
	const searchMs = (await page.evaluate(() => performance.now())) - searchStart;
	return { categoryMs, searchMs };
}
