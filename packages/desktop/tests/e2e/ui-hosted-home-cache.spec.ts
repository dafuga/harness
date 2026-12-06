import { expect, test, type Page } from '../../../../test/support/browserTest';
import { todayIso } from '../../../reports/src/lib/projects-sessions/hub-home/hubCalendarModel';
import { captureSignedInHome, hostedFixture } from './ui-hosted-fixture';

async function openReminders(page: Page, now: number) {
	await page.getByRole('button', { name: /^Reminders(?: \d+)?$/ }).click();
	if (todayIso(now - 3_600_000).slice(0, 7) !== todayIso(now).slice(0, 7))
		await page.getByRole('button', { name: 'Previous month' }).click();
	await page.getByRole('button', { name: 'Show as a list' }).click();
	await expect(page.getByRole('region', { name: 'Reminders by day' })).toBeVisible();
}

test('signed-in Home restores its reminders while it waits for Tracker', async ({ page }) => {
	test.setTimeout(60_000);
	const now = Date.now();
	await hostedFixture(page);
	await page.clock.setFixedTime(new Date(now));
	await page.goto('/');
	await openReminders(page, now);
	const reminder = page.getByRole('listitem').filter({ hasText: 'Water the sample plant' });
	await expect(reminder).toBeVisible({ timeout: 20_000 });
	await page.evaluate(() => sessionStorage.setItem('fixtureHoldHome', 'yes'));
	await page.reload({ waitUntil: 'domcontentloaded' });
	const marker = page.getByRole('status', { name: 'Home data freshness' });
	await expect(marker).toHaveText('Updating…');
	await openReminders(page, now);
	await expect(reminder).toBeVisible();
	await captureSignedInHome(page, 'cached');
	await page.evaluate(() => sessionStorage.removeItem('fixtureHoldHome'));
	await expect(marker).toBeEmpty();
	await page.goto('/?view=needs-you');
	await expect(page.getByText('Review the launch plan')).toBeVisible();
	await expect(reminder).toHaveCount(0);
});

test('Mac Home only restores the verified account and sign-out clears that reading', async ({
	page
}) => {
	const now = Date.now();
	await hostedFixture(page);
	await page.clock.setFixedTime(new Date(now));
	await page.goto('/');
	await openReminders(page, now);
	const reminder = page.getByRole('listitem').filter({ hasText: 'Water the sample plant' });
	await expect(reminder).toBeVisible();
	await page.evaluate(() => {
		sessionStorage.setItem('fixtureHoldHome', 'yes');
		sessionStorage.setItem('fixtureActor', 'google:other');
	});
	await page.reload({ waitUntil: 'domcontentloaded' });
	const account = page.getByRole('button', { name: 'Account', exact: true });
	const loading = page.getByRole('status').filter({ hasText: 'Loading Harness…' });
	await expect(loading).toBeVisible();
	await expect(reminder).toHaveCount(0);

	await page.evaluate(() => sessionStorage.removeItem('fixtureActor'));
	await page.reload({ waitUntil: 'domcontentloaded' });
	await openReminders(page, now);
	await expect(reminder).toBeVisible();
	await account.click();
	await page.getByRole('button', { name: 'Sign out', exact: true }).click();
	await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
	await page.evaluate(() => sessionStorage.setItem('fixtureHostedState', 'signed-in'));
	await page.reload({ waitUntil: 'domcontentloaded' });
	await expect(loading).toBeVisible();
	await expect(reminder).toHaveCount(0);
	await page.evaluate(() => sessionStorage.removeItem('fixtureHoldHome'));
	await openReminders(page, now);
	await expect(reminder).toBeVisible();
});
