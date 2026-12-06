import { expect, test, type Page } from '../../../../test/support/browserTest';
import { homeClock } from './hub-home-fixture-data';
import { hubHomeFixture } from './hub-home-fixture';
import { chooseTheme } from '../../../../test/support/chooseTheme';

/** The /reminders page: a status line above the Work and Personal lists, with Done and Snooze. */
test.setTimeout(60000);

const sizes = {
	desktop: { width: 1440, height: 900 },
	tablet: { width: 920, height: 800 },
	phone: { width: 390, height: 844 }
};
const armed = (hours: number) => new Date(homeClock + hours * 3_600_000).toISOString();
const sample = (itemId: string, title: string, hours: number, group: 'work' | 'personal') => ({
	itemId,
	title,
	at: armed(hours),
	repeats: null,
	group,
	project: group === 'work' ? 'sample-hub' : null,
	updatedAt: armed(-24)
});
const reminders = [
	sample('work-0', 'Renew the sample sign-in', -2, 'work'),
	sample('work-1', 'Send the sample invoice', 44, 'work'),
	sample('home-0', 'Water the sample plant', 20, 'personal')
];

async function shot(page: Page, name: string) {
	if (process.env.TAKE_SCREENSHOT !== 'true') return;
	const directory = process.env.SCREENSHOT_DIR ?? 'test-results/reminders-page';
	await page.screenshot({
		path: `${directory}/${name}.png`,
		animations: 'disabled',
		fullPage: true
	});
}

for (const size of ['desktop', 'tablet', 'phone'] as const)
	test(`Reminders page lists Work and Personal under one status line (${size})`, async ({
		page
	}) => {
		await page.setViewportSize(sizes[size]);
		await chooseTheme(page, 'dark');
		await page.emulateMedia({ reducedMotion: 'reduce' });
		const fixture = await hubHomeFixture(page, 'default');
		fixture.snapshot.reminders = reminders;
		await page.goto('/reminders');
		const status = page.getByRole('status').filter({ hasText: 'due now' });
		await expect(status).toHaveText('1 due now');
		await expect(page.getByRole('region', { name: 'Work' }).getByRole('listitem')).toHaveCount(2);
		await expect(page.getByRole('region', { name: 'Personal' }).getByRole('listitem')).toHaveCount(
			1
		);
		await expect(page.getByRole('button', { name: 'Done: Water the sample plant' })).toBeVisible();
		await expect(
			page.getByRole('button', { name: 'Snooze: Water the sample plant' })
		).toBeVisible();
		const width = await page.evaluate(() => document.documentElement.scrollWidth);
		expect(width).toBeLessThanOrEqual(sizes[size].width);
		await shot(page, `${size}-reminders`);
	});

test('Reminders page with no reminders keeps its status line', async ({ page }) => {
	const fixture = await hubHomeFixture(page, 'default');
	fixture.snapshot.reminders = [];
	await page.goto('/reminders');
	await expect(page.getByRole('status').filter({ hasText: 'due now' })).toHaveText(
		'Nothing due now'
	);
});
