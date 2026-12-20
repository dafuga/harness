import { expect, test, type Page } from '../../../../test/support/browserTest';
import { homeClock } from './hub-home-fixture-data';
import { hubHomeFixture } from './hub-home-fixture';
import type { HomeReminder } from '../../../reports/src/lib/projects-sessions/hub-home/hubHome.types';
import { snoozeChoices } from '../../../reports/src/lib/projects-sessions/hub-home/reminderTimes';
import { chooseTheme } from '../../../../test/support/chooseTheme';

/**
 * The harness-built Reminders page at /?page=reminders, inside the Hub shell, with Tracker
 * reminders from the Home fixture. Done and Snooze send the Home reminder messages, a title opens
 * the detail dialog and New reminder opens the creation dialog.
 * TAKE_SCREENSHOT=true keeps the pictures in SCREENSHOT_DIR.
 */
test.setTimeout(90000);

const sizes = {
	desktop: { width: 1440, height: 900 },
	compact: { width: 768, height: 1024 },
	tablet: { width: 834, height: 1112 },
	phone: { width: 390, height: 844 }
};
const armed = (hours: number) => new Date(homeClock + hours * 3_600_000).toISOString();
const base = { repeats: null, updatedAt: armed(-24) };
const reminders = [
	{ itemId: 'w-0', title: 'Renew the sample sign-in', project: 'sample-hub', at: armed(-2) },
	{ itemId: 'w-1', title: 'Send the sample invoice', project: 'sample-hub', at: armed(26) },
	{ itemId: 'w-2', title: 'Review the sample release', project: 'sample-chain', at: armed(90) }
]
	.map<HomeReminder>((entry) => ({ ...base, ...entry, group: 'work' }))
	.concat(
		[
			{ itemId: 'p-0', title: 'Water the sample plant', at: armed(-1), repeats: 'Weekly' },
			{ itemId: 'p-1', title: 'Charge the sample camera', at: armed(5) },
			{ itemId: 'p-2', title: 'Book a sample dentist visit', at: armed(50) }
		].map((entry) => ({ ...base, ...entry, group: 'personal' as const, project: null }))
	)
	.sort((a, b) => a.at.localeCompare(b.at));

async function shot(page: Page, name: string) {
	if (process.env.TAKE_SCREENSHOT !== 'true') return;
	const directory = process.env.SCREENSHOT_DIR ?? 'test-results/built-reminders';
	await page.evaluate(() => document.fonts.ready);
	await page.screenshot({
		path: `${directory}/${name}.png`,
		animations: 'disabled',
		fullPage: true
	});
}

const saved = (page: Page) => page.locator('.hbr-status[role="status"]');
const rows = (page: Page) =>
	page.locator('[data-harness-component="schedules-page"] [data-harness-component="list-row"]');
const row = (page: Page, title: string) => rows(page).filter({ hasText: title });

async function expectReminderLayout(page: Page, size: keyof typeof sizes) {
	for (const item of await rows(page).all()) {
		const title = (await item.locator('[data-action="open"]').boundingBox())!;
		const snooze = item.getByRole('button', { name: 'Snooze' });
		const done = item.getByRole('button', { name: 'Done' });
		const left = (await snooze.boundingBox())!;
		const right = (await done.boundingBox())!;
		expect(left.y).toBeCloseTo(right.y, 0);
		expect(left.x + left.width).toBeLessThanOrEqual(right.x);
		expect(right.x + right.width).toBeLessThanOrEqual(sizes[size].width);
		if (size !== 'phone') {
			expect(left.x).toBeGreaterThanOrEqual(title.x + title.width);
			expect(left.y + left.height / 2).toBeCloseTo(title.y + title.height / 2, 0);
		}
	}
}

for (const size of ['compact', 'desktop', 'tablet', 'phone'] as const) {
	test(`built Reminders page lists live reminders and its buttons act (${size})`, async ({
		page
	}) => {
		await page.setViewportSize(sizes[size]);
		await chooseTheme(page, 'light');
		await page.emulateMedia({ reducedMotion: 'reduce' });
		const fixture = await hubHomeFixture(page, 'default');
		fixture.snapshot.reminders = reminders;
		await page.goto('/?page=reminders');
		// The first visit compiles the page on a cold development server.
		await expect(page.getByText('2 due now · 4 coming up')).toBeVisible({
			timeout: 30000
		});
		await expect(page.locator('[data-harness-component="calendar-page"]')).toHaveCount(0);
		await expect(rows(page)).toHaveCount(6);
		await expect(row(page, 'Renew the sample sign-in')).toContainText('Due now');
		await expect(row(page, 'Water the sample plant')).toContainText('Weekly');
		const width = await page.evaluate(() => document.documentElement.scrollWidth);
		expect(width).toBeLessThanOrEqual(sizes[size].width);
		await shot(page, `${size}-list`);
		await expectReminderLayout(page, size);

		await row(page, 'Charge the sample camera')
			.getByRole('button', { name: 'Charge the sample camera' })
			.click();
		const detail = page.getByRole('dialog', { name: 'Charge the sample camera' });
		await expect(detail.getByRole('button', { name: 'Done' })).toBeVisible();
		await detail.getByRole('button', { name: 'Close' }).click();
		await expect(detail).toHaveCount(0);

		await row(page, 'Water the sample plant').getByRole('button', { name: 'Snooze' }).click();
		const sheet = page.getByRole('dialog', { name: 'Water the sample plant' });
		await sheet.getByRole('group', { name: 'Snooze until' }).getByRole('button').first().click();
		await expect(saved(page)).toHaveText('Water the sample plant: Saved', {
			timeout: 15000
		});
		await row(page, 'Renew the sample sign-in').getByRole('button', { name: 'Done' }).click();
		await expect(saved(page)).toHaveText('Renew the sample sign-in: Saved', {
			timeout: 15000
		});
		await expect(row(page, 'Renew the sample sign-in').getByRole('button')).toHaveCount(1);
		expect(fixture.sent).toMatchObject([
			{
				kind: 'reminder-snooze',
				itemId: 'p-0',
				armed: armed(-1),
				until: snoozeChoices(homeClock)[0].until
			},
			{ kind: 'reminder-done', itemId: 'w-0', armed: armed(-2) }
		]);
		await shot(page, `${size}-saved`);

		await page.getByRole('button', { name: 'New reminder' }).click();
		await expect(page.getByRole('dialog', { name: 'New reminder' })).toBeVisible();
		await shot(page, `${size}-new-reminder`);
	});
}

test('the shell still moves from the built Reminders page to Tasks', async ({ page }) => {
	await page.setViewportSize(sizes.desktop);
	await chooseTheme(page, 'light');
	const fixture = await hubHomeFixture(page, 'default');
	fixture.snapshot.reminders = reminders;
	await page.goto('/?page=reminders');
	await expect(rows(page)).toHaveCount(6);
	await page
		.getByRole('navigation', { name: 'Pages' })
		.getByRole('button', { name: /^Tasks/ })
		.click();
	await expect(rows(page)).toHaveCount(0);
	await expect(page.getByRole('heading', { name: 'Tasks', level: 1 })).toBeVisible();
	await shot(page, 'desktop-nav-tasks');
});
