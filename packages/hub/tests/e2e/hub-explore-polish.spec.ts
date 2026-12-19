import type { Page } from '@playwright/test';
import { expect, test } from '../../../../test/support/browserTest';

const SHOT_DIR = process.env.EXPLORE_POLISH_SHOT_DIR;

const VIEWPORTS = [
	{ name: 'desktop', width: 1440, height: 900 },
	{ name: 'tablet', width: 768, height: 1024 },
	{ name: 'mobile', width: 390, height: 844 }
] as const;

async function waitForImages(page: Page) {
	await page.evaluate(async () => {
		await Promise.all(
			Array.from(document.querySelectorAll('img')).map((img) =>
				img.complete
					? Promise.resolve()
					: new Promise((resolve) => {
							img.addEventListener('load', resolve, { once: true });
							img.addEventListener('error', resolve, { once: true });
						})
			)
		);
	});
}

async function assertCleanPage(page: Page, errors: string[]) {
	await waitForImages(page);
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth
	);
	expect(overflow).toBeLessThanOrEqual(1);

	const brokenImages = await page.evaluate(() =>
		Array.from(document.querySelectorAll('img'))
			.filter((img) => !img.complete || img.naturalWidth === 0)
			.map((img) => img.getAttribute('src') ?? img.alt)
	);
	expect(brokenImages).toEqual([]);
	expect(errors).toEqual([]);
}

for (const vp of VIEWPORTS) {
	test(`Explore Factories, Pages, and Components pass dark-mode polish (${vp.name})`, async ({
		page
	}) => {
		const errors: string[] = [];
		page.on('console', (msg) => {
			if (msg.type() === 'error') errors.push(msg.text());
		});
		page.on('pageerror', (err) => errors.push(err.message));

		await page.emulateMedia({ colorScheme: 'dark' });
		await page.setViewportSize({ width: vp.width, height: vp.height });

		// 1. Factories tab
		await page.goto('/explore?tab=factories');
		await expect(page.getByRole('heading', { name: 'Factories', exact: true })).toBeVisible();
		await expect(page.getByText('Used by: Not recorded')).toHaveCount(0);
		await expect(page.locator('.pf-status[data-status="Design only"]')).toHaveCount(0);
		const factoryNames = await page.locator('.pf-card h3').allTextContents();
		expect(factoryNames.length).toBeGreaterThanOrEqual(30);
		expect(factoryNames.some((n) => /^Hub[A-Z].*PageFactory$|^HubPagesShellFactory$/.test(n))).toBe(
			false
		);
		await assertCleanPage(page, errors);
		if (SHOT_DIR) {
			await page.screenshot({ path: `${SHOT_DIR}/explore-factories-${vp.name}.png` });
		}

		// Click a factory to verify detail drawer and declared contract.
		await page.locator('.pf-card', { hasText: 'ExplorerFactory' }).click();
		await expect(
			page.getByRole('complementary', { name: 'ExplorerFactory details' })
		).toBeVisible();
		await expect(page.getByText('Used by: Not recorded')).toHaveCount(0);

		// 2. Pages tab
		await page.goto('/explore?tab=pages');
		await expect(page.getByRole('heading', { name: 'Pages', exact: true })).toBeVisible();
		await page.locator('.exp-thumb').first().waitFor({ state: 'visible' });
		await page.evaluate(async () => {
			await Promise.all(
				Array.from(document.querySelectorAll('img')).map((img) =>
					img.complete
						? Promise.resolve()
						: new Promise((r) => img.addEventListener('load', r, { once: true }))
				)
			);
		});
		await assertCleanPage(page, errors);
		if (SHOT_DIR) {
			await page.screenshot({ path: `${SHOT_DIR}/explore-pages-${vp.name}.png` });
		}

		// Click HubTasksDuetPage to verify detail panel + dark screenshots + contract.
		await page.locator('.exp-card', { hasText: 'HubTasksDuetPage' }).click();
		const detail = page.getByRole('complementary', { name: 'HubTasksDuetPage details' });
		await expect(detail).toBeVisible();
		await expect(detail.getByText('Inputs')).toBeVisible();
		await expect(detail.getByText('Desktop (1440px dark)')).toBeVisible();
		await assertCleanPage(page, errors);

		// 3. Components tab
		await page.goto('/explore?tab=components');
		await expect(page.getByRole('heading', { name: 'Components', exact: true })).toBeVisible();
		await expect(page.getByText('Used by: Not recorded')).toHaveCount(0);
		await expect(
			page.locator('.exp-card', { has: page.locator('strong', { hasText: /^FeedbackWidget$/ }) })
		).toContainText('HubFeedbackOverlay');
		await assertCleanPage(page, errors);
		if (SHOT_DIR) {
			await page.screenshot({ path: `${SHOT_DIR}/explore-components-${vp.name}.png` });
		}
	});
}
