import type { Page } from '@playwright/test';
import { expect, test } from '../../../../test/support/browserTest';
import { hostedFixture, userCode, verificationUrl } from './ui-hosted-fixture';

const viewports = [
	{ name: 'desktop', width: 1440, height: 900 },
	{ name: 'tablet', width: 820, height: 1180 },
	{ name: 'phone', width: 390, height: 844 }
] as const;

async function ready(page: Page) {
	await page.evaluate(async () => {
		await document.fonts.ready;
		await Promise.all(Array.from(document.images, (image) => image.decode()));
	});
}

test('AccountSignIn preserves the dark Google pill and handles wait, code and cancel', async ({
	page
}) => {
	test.setTimeout(120_000);
	const artifacts = process.env.HEADLESS_RUN_ARTIFACTS ?? '/tmp';
	await hostedFixture(page, 'signed-out');
	await page.goto('/');
	const google = page.getByRole('button', { name: 'Sign in with Google' });
	await expect(google).toBeVisible({ timeout: 60_000 });
	await expect(google).toHaveCSS('background-color', 'rgb(32, 33, 36)');
	await expect(google).toHaveCSS('color', 'rgb(255, 255, 255)');
	await expect(google).toHaveCSS('border-radius', '9999px');
	await expect(google).toHaveCSS('color-scheme', 'normal');
	expect((await google.boundingBox())!.height).toBeGreaterThanOrEqual(44);

	for (const viewport of viewports) {
		await page.setViewportSize({ width: viewport.width, height: viewport.height });
		await ready(page);
		const overflow = await page.evaluate(
			() => document.documentElement.scrollWidth - document.documentElement.clientWidth
		);
		expect(overflow, viewport.name).toBe(0);
		if (process.env.TAKE_SCREENSHOT === 'true') {
			await page.screenshot({
				path: `${artifacts}/0acrym-account-sign-in-${viewport.name}.png`
			});
		}
	}

	await page.setViewportSize({ width: 1440, height: 900 });
	await page.evaluate(() => {
		document.documentElement.dataset.theme = 'light';
	});
	await google.click();
	const waiting = page.getByRole('status');
	const cancel = page.getByRole('button', { name: 'Cancel', exact: true });
	await expect(waiting).toHaveText('Waiting for Google…');
	await expect(cancel).toBeVisible();
	await expect(waiting).toHaveCSS('background-color', 'rgb(36, 36, 36)');
	await expect(waiting).toHaveCSS('color', 'rgb(245, 244, 241)');
	await expect(cancel).toHaveCSS('background-color', 'rgb(36, 36, 36)');
	await expect(cancel).toHaveCSS('color', 'rgb(245, 244, 241)');
	expect((await cancel.boundingBox())!.height).toBeGreaterThanOrEqual(44);
	if (process.env.TAKE_SCREENSHOT === 'true') {
		await ready(page);
		await page.screenshot({ path: `${artifacts}/0acrym-account-sign-in-light-waiting.png` });
	}
	await cancel.click();
	await expect(google).toBeVisible();

	await page.getByRole('button', { name: 'Use a one-time code' }).click();
	await expect(page.getByText(userCode, { exact: true })).toBeVisible();
	await expect(page.getByText(verificationUrl, { exact: true })).toBeVisible();
	if (process.env.TAKE_SCREENSHOT === 'true') {
		await ready(page);
		await page.screenshot({ path: `${artifacts}/0acrym-account-sign-in-device-code.png` });
	}
	await cancel.click();
	await expect(google).toBeVisible();
	await expect(page.getByText(userCode, { exact: true })).toHaveCount(0);
});
