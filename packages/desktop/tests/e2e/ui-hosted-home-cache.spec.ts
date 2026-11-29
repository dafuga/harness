import { expect, test } from '../../../../test/support/browserTest';
import { captureSignedInHome, hostedFixture } from './ui-hosted-fixture';

test('signed-in Home restores its reminders while it waits for Tracker', async ({ page }) => {
	test.setTimeout(60_000);
	await hostedFixture(page);
	await page.goto('/');
	const reminder = page.getByText('Water the sample plant', { exact: true });
	await expect(reminder).toBeVisible({ timeout: 20_000 });
	await page.evaluate(() => sessionStorage.setItem('fixtureHoldHome', 'yes'));
	await page.reload({ waitUntil: 'domcontentloaded' });
	const marker = page.getByRole('status', { name: 'Home data freshness' });
	await expect(marker).toHaveText('Updating…');
	await expect(reminder).toBeVisible();
	await captureSignedInHome(page, 'cached');
	await page.evaluate(() => sessionStorage.removeItem('fixtureHoldHome'));
	await expect(marker).toBeEmpty();
	await page.getByRole('link', { name: 'Needs you', exact: true }).click();
	await expect(page.getByText('Review the launch plan')).toBeVisible();
	await expect(reminder).toHaveCount(0);
});

test('Mac Home only restores the verified account and sign-out clears that reading', async ({
	page
}) => {
	await hostedFixture(page);
	await page.goto('/');
	const reminder = page.getByText('Water the sample plant', { exact: true });
	await expect(reminder).toBeVisible();
	await page.evaluate(() => {
		sessionStorage.setItem('fixtureHoldHome', 'yes');
		sessionStorage.setItem('fixtureActor', 'google:other');
	});
	await page.reload({ waitUntil: 'domcontentloaded' });
	const account = page.getByRole('button', { name: 'Account', exact: true });
	await expect(account).toBeVisible();
	await expect(reminder).toHaveCount(0);

	await page.evaluate(() => sessionStorage.removeItem('fixtureActor'));
	await page.reload({ waitUntil: 'domcontentloaded' });
	await expect(reminder).toBeVisible();
	await account.click();
	await page.getByRole('button', { name: 'Sign out', exact: true }).click();
	await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
	await page.evaluate(() => sessionStorage.setItem('fixtureHostedState', 'signed-in'));
	await page.reload({ waitUntil: 'domcontentloaded' });
	await expect(account).toBeVisible();
	await expect(reminder).toHaveCount(0);
	await page.evaluate(() => sessionStorage.removeItem('fixtureHoldHome'));
	await expect(reminder).toBeVisible();
});
