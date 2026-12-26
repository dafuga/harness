import { expect, test, type Page } from '../../../../test/support/browserTest';
import { homeClock } from './hub-home-fixture-data';
import { hubHomeFixture } from './hub-home-fixture';
import { chooseTheme } from '../../../../test/support/chooseTheme';
import type {
	HomeReminder,
	HomeRun
} from '../../../reports/src/lib/projects-sessions/hub-home/hubHome.types';

/** SchedulesJobs and SchedulesCalendar tab behavior at /?page=reminders. Visual comparison runs in harness test units. */
test.setTimeout(90000);

const sizes = {
	desktop: { width: 1440, height: 900 },
	tablet: { width: 834, height: 1194 },
	phone: { width: 390, height: 844 }
};
const armed = (hours: number) => new Date(homeClock + hours * 3_600_000).toISOString();
const reminders: HomeReminder[] = [
	{
		itemId: 'w-0',
		title: 'Follow up on the access application',
		project: 'sample-hub',
		at: armed(-1),
		updatedAt: armed(-24),
		repeats: null,
		group: 'work'
	},
	{
		itemId: 'p-0',
		title: 'Check the exam dates',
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
		at: armed(9.5),
		agent: 'Assistant',
		machine: 'sample device',
		source: 'tracker',
		paused: false,
		recurring: true,
		jobVersion: armed(-4),
		scheduleText: 'Every day at 08:00',
		lastRunAt: armed(-2),
		lastRunResult: 'sent'
	},
	{
		id: 'job-2',
		title: 'Exam page watch',
		at: armed(3),
		agent: 'Monitor',
		machine: 'second device',
		source: 'tracker',
		paused: true,
		recurring: true,
		jobVersion: armed(-4),
		scheduleText: 'Every day at 10:00',
		lastRunAt: armed(-20)
	}
];

async function checkList(page: Page, width: number) {
	const panel = page.locator('[data-part="SchedulesPage"]');
	await expect(panel.getByText('1 due now · 1 coming up')).toBeVisible({ timeout: 30000 });
	await expect(panel.getByText('1 due now', { exact: true })).toBeVisible();
	const due = panel.locator('[data-id="w-0"] [data-field="quietLine"]');
	await expect(due).toContainText('Due now');
	await expect(due).toHaveCSS('color', 'rgb(243, 173, 65)');
	const frame = panel.getByRole('group', { name: 'Schedule view' });
	const geometry = await frame.evaluate((element) => {
		const rect = element.getBoundingClientRect();
		const parent = element.parentElement!.getBoundingClientRect();
		const last = element.lastElementChild!.getBoundingClientRect();
		return { free: parent.width - rect.width, inset: rect.right - last.right };
	});
	expect(geometry.inset).toBeLessThan(8);
	if (width === sizes.phone.width) expect(geometry.free).toBeCloseTo(0);
	else expect(geometry.free).toBeGreaterThan(40);
	const cards = panel.locator('.two > .card');
	await expect(cards).toHaveCount(2);
	const [work, personal] = await cards.evaluateAll((nodes) =>
		nodes.map((node) => node.getBoundingClientRect().toJSON())
	);
	if (width === sizes.desktop.width) expect(work.y).toBe(personal.y);
	else {
		expect(work.x).toBe(personal.x);
		expect(personal.y).toBeGreaterThan(work.bottom);
	}
}

for (const size of ['desktop', 'tablet', 'phone'] as const) {
	test(`Schedules jobs and calendar views render real states (${size})`, async ({ page }) => {
		await page.setViewportSize(sizes[size]);
		await chooseTheme(page, 'dark');
		await page.emulateMedia({ reducedMotion: 'reduce' });
		const fixture = await hubHomeFixture(page, 'default');
		fixture.snapshot.reminders = reminders;
		fixture.snapshot.scheduled = runs;
		await page.goto('/?page=reminders');
		await checkList(page, sizes[size].width);
		await expect(page.getByRole('heading', { name: 'Schedules' }).first()).toBeVisible();

		await page.getByRole('button', { name: 'Repeating jobs', exact: true }).click();
		const jobs = page.locator('[data-part="SchedulesJobs"]');
		await expect(jobs).toBeVisible();
		await expect(page.getByText('1 repeating jobs on · 1 paused')).toBeVisible();
		await expect(jobs.getByText('Morning brief')).toBeVisible();
		await expect(jobs.getByText('Assistant · Every day at 08:00 · sample device')).toBeVisible();
		await expect(jobs.getByText(/Next: Tomorrow .* · Last: Today .*, sent/)).toBeVisible();
		await expect(jobs.getByText('Exam page watch')).toBeVisible();
		await expect(jobs.getByRole('button', { name: 'Run now' })).toHaveCount(2);
		await expect(jobs.locator('[role="switch"][aria-label="Morning brief pause"]')).toHaveAttribute(
			'aria-checked',
			'true'
		);
		await expect(
			jobs.locator('[role="switch"][aria-label="Exam page watch resume"]')
		).toHaveAttribute('aria-checked', 'false');

		await page.getByRole('button', { name: 'Calendar', exact: true }).click();
		const calendar = page.locator('[data-part="SchedulesCalendar"]');
		await expect(calendar).toBeVisible();
		await expect(calendar.getByRole('heading', { name: 'November 2026' })).toBeVisible();
		await expect(calendar.locator('[aria-current="date"]')).toBeVisible();
		await expect(calendar.getByText('Follow up on the access application').first()).toBeVisible();
		await page.getByRole('group', { name: 'Schedule view' }).getByText('Reminders').click();
		await expect(page.locator('[data-id="w-0"]')).toBeVisible();
	});

	test(`Schedules loading and empty states (${size})`, async ({ page }) => {
		await page.setViewportSize(sizes[size]);
		const fixture = await hubHomeFixture(page, 'loading');
		fixture.snapshot.reminders = [];
		fixture.snapshot.scheduled = [];
		await page.goto('/?page=reminders');
		const panel = page.locator('[data-part="SchedulesPage"]');
		const blocks = panel.locator('.compact-skeleton');
		await expect(blocks).toHaveCount(6, { timeout: 30000 });
		await expect(panel.getByRole('group', { name: 'Schedule view' })).toHaveCount(0);
		const columns = await blocks.evaluateAll(
			(nodes) => new Set(nodes.map((node) => node.getBoundingClientRect().left)).size
		);
		expect(columns).toBe({ desktop: 3, tablet: 2, phone: 1 }[size]);
		fixture.release();
		await expect(panel.getByText('Nothing scheduled')).toBeVisible();
		await expect(
			panel.getByText('Ask an agent to remind you, or to do something every day.')
		).toBeVisible();
	});

	test(`Schedules retries after a missing reminder response (${size})`, async ({ page }) => {
		await page.setViewportSize(sizes[size]);
		const fixture = await hubHomeFixture(page, 'empty');
		fixture.snapshot.scheduled = [];
		await page.goto('/?page=reminders');
		const panel = page.locator('[data-part="SchedulesPage"]');
		await expect(panel.getByText('This page could not load')).toBeVisible({ timeout: 30000 });
		await expect(panel.getByRole('group', { name: 'Schedule view' })).toHaveCount(0);
		fixture.snapshot.reminders = reminders;
		await panel.getByRole('button', { name: 'Try again' }).click();
		await expect(panel.getByText('1 due now · 1 coming up')).toBeVisible({ timeout: 30000 });
	});
}
