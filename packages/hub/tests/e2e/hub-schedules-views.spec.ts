import { expect, test, type Page } from '../../../../test/support/browserTest';
import { homeClock } from './hub-home-fixture-data';
import { hubHomeFixture } from './hub-home-fixture';
import { chooseTheme } from '../../../../test/support/chooseTheme';
import type {
	HomeReminder,
	HomeRun
} from '../../../reports/src/lib/projects-sessions/hub-home/hubHome.types';

/** SchedulesJobs and SchedulesCalendar tab views at /?page=reminders, dark like the prototype refs. */
test.setTimeout(90000);

const sizes = {
	desktop: { width: 1440, height: 900 },
	phone: { width: 390, height: 844 }
};
const armed = (hours: number) => new Date(homeClock + hours * 3_600_000).toISOString();
const reminders: HomeReminder[] = [
	{
		itemId: 'w-0',
		title: 'Follow up on the access application',
		project: 'sample-hub',
		at: armed(0),
		updatedAt: armed(-24),
		repeats: null,
		group: 'work'
	},
	{
		itemId: 'p-0',
		title: 'Check the Valencia exam dates',
		project: null,
		at: armed(1),
		updatedAt: armed(-24),
		repeats: null,
		group: 'personal'
	}
];
const runs: HomeRun[] = [
	{
		id: 'job-1',
		title: 'Morning brief',
		at: armed(26),
		agent: 'Ember',
		machine: 'daniel-primary-mbp',
		source: 'tracker',
		paused: false,
		recurring: true,
		jobVersion: armed(-4),
		scheduleText: 'Every day at 08:00',
		lastRunAt: armed(-2)
	},
	{
		id: 'job-2',
		title: 'Exam page watch',
		at: armed(3),
		agent: 'Gemini',
		machine: 'greymass-nuc',
		source: 'tracker',
		paused: true,
		recurring: true,
		jobVersion: armed(-4),
		scheduleText: 'Every day at 10:00',
		lastRunAt: armed(-20)
	}
];

async function shot(page: Page, name: string) {
	if (process.env.TAKE_SCREENSHOT !== 'true') return;
	const directory = process.env.SCREENSHOT_DIR ?? 'test-results/schedules-views';
	await page.evaluate(() => document.fonts.ready);
	await page.screenshot({
		path: `${directory}/${name}.png`,
		animations: 'disabled',
		fullPage: true
	});
}

async function unitShot(page: Page, part: string, name: string) {
	if (process.env.TAKE_SCREENSHOT !== 'true') return;
	const directory = process.env.SCREENSHOT_DIR ?? 'test-results/schedules-views';
	await page.evaluate(() => document.fonts.ready);
	await page.locator(`[data-part="${part}"]`).screenshot({
		path: `${directory}/${name}.png`,
		animations: 'disabled'
	});
}

for (const size of ['desktop', 'phone'] as const) {
	test(`Schedules jobs and calendar views match the prototype (${size})`, async ({ page }) => {
		await page.setViewportSize(sizes[size]);
		await chooseTheme(page, 'dark');
		await page.emulateMedia({ reducedMotion: 'reduce' });
		const fixture = await hubHomeFixture(page, 'default');
		fixture.snapshot.reminders = reminders;
		fixture.snapshot.scheduled = runs;
		await page.goto('/?page=reminders');
		await expect(page.getByRole('heading', { name: 'Schedules' })).toBeVisible({
			timeout: 30000
		});

		await page.getByRole('button', { name: 'Repeating jobs', exact: true }).click();
		const jobs = page.locator('[data-part="SchedulesJobs"]');
		await expect(jobs).toBeVisible();
		await expect(page.getByText('1 repeating jobs on · 1 paused')).toBeVisible();
		await expect(jobs.getByText('Morning brief')).toBeVisible();
		await expect(jobs.getByText('Ember · Every day at 08:00 · daniel-primary-mbp')).toBeVisible();
		await expect(jobs.getByText('Exam page watch')).toBeVisible();
		await expect(jobs.getByRole('button', { name: 'Run now' })).toHaveCount(2);
		await expect(jobs.locator('[role="switch"][aria-label="Morning brief pause"]')).toHaveAttribute(
			'aria-checked',
			'true'
		);
		await expect(
			jobs.locator('[role="switch"][aria-label="Exam page watch resume"]')
		).toHaveAttribute('aria-checked', 'false');
		await shot(page, `schedules-jobs-page-${size}`);
		await unitShot(page, 'SchedulesJobs', `schedules-jobs-${size}`);

		await page.getByRole('button', { name: 'Calendar', exact: true }).click();
		const calendar = page.locator('[data-part="SchedulesCalendar"]');
		await expect(calendar).toBeVisible();
		await expect(calendar.getByRole('heading', { name: 'November 2026' })).toBeVisible();
		await expect(calendar.locator('[aria-current="date"]')).toBeVisible();
		await expect(calendar.getByText('Follow up on the access application').first()).toBeVisible();
		await shot(page, `schedules-calendar-page-${size}`);
		await unitShot(page, 'SchedulesCalendar', `schedules-calendar-${size}`);
	});
}
