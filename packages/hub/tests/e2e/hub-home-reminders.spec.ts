import { expect, test, type Page } from '../../../../test/support/browserTest';
import { homeClock } from './hub-home-fixture-data';
import { hubHomeFixture } from './hub-home-fixture';
import { reminderShortTitle } from '../../../reports/src/lib/projects-sessions/hub-home/reminderShortTitle';
import { snoozeChoices } from '../../../reports/src/lib/projects-sessions/hub-home/reminderTimes';
import { chooseTheme } from '../../../../test/support/chooseTheme';

/**
 * Upcoming reminders on Home: a Work card and a Personal card of one-line rows. A row has a short
 * title, a due chip and small Done and Snooze buttons; the full text and Snooze choices open in a
 * dialog.
 * TAKE_SCREENSHOT=true keeps the pictures in SCREENSHOT_DIR.
 */
test.setTimeout(60000);

const sizes = {
	desktop: { width: 1440, height: 900 },
	tablet: { width: 920, height: 800 },
	phone: { width: 390, height: 844 }
};
const command = 'python3 -I ~/sample/bin/sample-approvals.py --json and report what is pending';
const armed = (hours: number) => new Date(homeClock + hours * 3_600_000).toISOString();
const titles = [
	'Water the sample plant',
	'Pick up sample groceries on the way home from the long walk by the river',
	'Book a sample room at https://example.com/rooms',
	'Send the sample follow-up',
	'Charge the sample camera',
	'Renew the sample card'
];
const personal = titles.map((title, index) => ({
	itemId: `reminder-${index}`,
	title,
	at: armed(index * 20 - 3),
	repeats: index === 0 ? 'Weekly' : null,
	group: 'personal' as const,
	project: null,
	updatedAt: armed(-24)
}));
const deadline = armed(166);
const snacks = {
	...personal[1],
	itemId: 'snacks',
	title: 'Get the snacks from Sintra and Porto',
	at: deadline,
	due: deadline
};
const work = [
	{ itemId: 'work-0', title: 'Renew the sample sign-in', project: 'sample-hub', at: armed(-70) },
	{ itemId: 'work-1', title: command, project: 'sample-chain', at: armed(44) },
	{ itemId: 'work-2', title: 'Send the sample invoice', project: 'sample-hub', at: armed(90) }
].map((entry) => ({ ...personal[0], ...entry, repeats: null, group: 'work' as const }));
const reminders = [...work, ...personal.slice(0, 4), snacks, ...personal.slice(4)].sort((a, b) =>
	a.at.localeCompare(b.at)
);

async function shot(page: Page, name: string) {
	if (process.env.TAKE_SCREENSHOT !== 'true') return;
	const directory = process.env.SCREENSHOT_DIR ?? 'test-results/reminders';
	await page.screenshot({
		path: `${directory}/${name}.png`,
		animations: 'disabled',
		fullPage: true
	});
}

for (const size of ['desktop', 'tablet', 'phone'] as const) {
	for (const scheme of ['dark', 'light'] as const) {
		test(`Upcoming reminders list Work and Personal with done and snooze (${size}, ${scheme})`, async ({
			page
		}) => {
			await page.setViewportSize(sizes[size]);
			await chooseTheme(page, scheme);
			await page.emulateMedia({ reducedMotion: 'reduce' });
			const fixture = await hubHomeFixture(page, 'default');
			fixture.snapshot.reminders = reminders;
			await page.goto('/?page=tasks');
			const section = page.getByRole('region', { name: 'Upcoming reminders', exact: true });
			await expect(section.locator('.hh-section-count')).toHaveText('10 in the next 14 days');
			const mine = section.getByRole('region', { name: 'Personal' });
			const jobs = section.getByRole('region', { name: 'Work' });
			// One list in time order: the project is on each row, with no heading per project.
			await expect(jobs.getByRole('heading', { level: 4 })).toHaveCount(0);
			const tasks = jobs.getByRole('listitem');
			await expect(tasks).toHaveCount(3);
			await expect(tasks.first().locator('.hh-reminder-chip')).toHaveText('Due now');
			await expect(tasks.first()).toContainText('sample-hub');
			// A command reads as a short plain title; the command itself is in the detail view.
			await expect(tasks.nth(1).locator('.hh-reminder-title')).toHaveText('Run sample approvals');
			await expect(jobs).not.toContainText('python3');
			const rows = mine.getByRole('listitem');
			await expect(rows).toHaveCount(7);
			await expect(mine.locator('.hh-reminders-count')).toHaveText('7');
			await expect(rows.first().locator('.hh-reminder-chip')).toHaveText('Due now');
			await expect(section).not.toContainText('Overdue');
			await expect(rows.first()).toContainText('Weekly');
			await expect(section.locator('input, textarea, select')).toHaveCount(0);
			await shot(page, `${size}-${scheme}-list`);

			// Done and Snooze are two small buttons with full-size targets that do not overlap.
			const done = rows.first().getByRole('button', { name: `Done: ${titles[0]}` });
			const later = rows.first().getByRole('button', { name: `Snooze: ${titles[0]}` });
			const [first, second] = [(await done.boundingBox())!, (await later.boundingBox())!];
			for (const box of [first, second]) {
				expect(box.width).toBeGreaterThanOrEqual(44);
				expect(box.height).toBeGreaterThanOrEqual(44);
			}
			expect(second.x).toBeGreaterThanOrEqual(first.x + first.width);
			const width = await page.evaluate(() => document.documentElement.scrollWidth);
			expect(width).toBeLessThanOrEqual(sizes[size].width);

			// The title opens the detail view, where the full text keeps its link.
			await rows
				.nth(2)
				.getByRole('button', { name: 'Book a sample room at example.com', exact: true })
				.click();
			const detail = page.getByRole('dialog', { name: 'Book a sample room at example.com' });
			const link = detail.getByRole('link', { name: 'https://example.com/rooms' });
			await expect(link).toHaveAttribute('href', 'https://example.com/rooms');
			await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
			await shot(page, `${size}-${scheme}-detail`);
			await detail.getByRole('button', { name: 'Close' }).click();
			await expect(detail).toHaveCount(0);

			await later.click();
			const sheet = page.getByRole('dialog', { name: titles[0] });
			const snooze = sheet.getByRole('group', { name: 'Snooze until' });
			await expect(snooze.getByRole('button')).toHaveText(['Tomorrow 09:00', 'Next week']);
			await shot(page, `${size}-${scheme}-snooze`);
			await snooze.getByRole('button', { name: 'Tomorrow 09:00' }).click();
			await expect(rows.first().getByRole('status')).toHaveText('Saved', { timeout: 15000 });
			await expect(sheet).toHaveCount(0);
			// A snoozed reminder still opens, with its result and nothing left to tap.
			await rows.first().getByRole('button', { name: titles[0], exact: true }).click();
			await expect(sheet.getByRole('status')).toHaveText('Saved');
			await expect(sheet.getByRole('button', { name: 'Done' })).toHaveCount(0);
			await sheet.getByRole('button', { name: 'Close' }).click();
			await expect(sheet).toHaveCount(0);
			await mine.getByRole('button', { name: `Done: ${reminderShortTitle(titles[1])}` }).click();
			await expect(rows.nth(1).getByRole('status')).toHaveText('Saved', { timeout: 15000 });
			expect(fixture.sent).toMatchObject([
				{
					kind: 'reminder-snooze',
					itemId: 'reminder-0',
					armed: personal[0].at,
					until: snoozeChoices(homeClock)[0].until
				},
				{ kind: 'reminder-done', itemId: 'reminder-1', armed: personal[1].at }
			]);
			await shot(page, `${size}-${scheme}-saved`);
			await expect(section.getByRole('button', { name: /^Show (all|more|fewer)/ })).toHaveCount(0);
			await expect(rows.filter({ hasText: snacks.title })).toContainText(/Due \w{3} \d/);
			const scroll = mine.getByRole('group', { name: 'Personal reminders' });
			await rows.last().scrollIntoViewIfNeeded();
			await expect(rows.last()).toBeInViewport();
			const offset = await scroll.evaluate((element) => element.scrollTop);
			if (size !== 'phone') expect(offset).toBeGreaterThan(0);
			else expect(offset).toBe(0);
			await shot(page, `${size}-${scheme}-all`);
		});
	}
}

test('old Needs you links open Tasks and keep reminders outside the question column', async ({
	page
}) => {
	const fixture = await hubHomeFixture(page, 'default');
	fixture.snapshot.reminders = reminders;
	await page.goto('/?view=needs-you');
	await expect(page).toHaveURL('/?page=tasks', { timeout: 45_000 });
	const questions = page.getByRole('region', { name: 'Needs you', exact: true });
	await expect(questions).toBeVisible();
	await expect(questions.getByText(titles[0])).toHaveCount(0);
	await expect(page.getByRole('region', { name: 'Upcoming reminders', exact: true })).toBeVisible();
});

for (const size of ['desktop', 'phone'] as const) {
	test(`a long reminder is one line in the list and whole in its detail view (${size})`, async ({
		page
	}) => {
		await page.setViewportSize(sizes[size]);
		const fixture = await hubHomeFixture(page, 'default');
		const title = 'Plan the sample weekend away and book every sample ticket. '.repeat(7).trim();
		fixture.snapshot.reminders = [{ ...personal[1], title }];
		await page.goto('/?page=tasks');
		const section = page.getByRole('region', { name: 'Upcoming reminders', exact: true });
		const short = 'Plan the sample weekend away and book every sample ticket';
		const row = section.getByRole('listitem');
		await expect(row).toHaveCount(1);
		expect((await row.boundingBox())!.height).toBeLessThanOrEqual(64);
		await expect(section.getByText(/^No work reminders/)).toBeVisible();
		// Work and Personal are the same size, side by side on desktop and stacked on a phone.
		const [work, mine] = await Promise.all(
			['Work', 'Personal'].map(
				async (name) => (await section.getByRole('region', { name }).boundingBox())!
			)
		);
		expect(Math.abs(work.width - mine.width)).toBeLessThanOrEqual(1);
		if (size === 'desktop') expect(Math.abs(work.height - mine.height)).toBeLessThanOrEqual(1);
		await row.getByRole('button', { name: short, exact: true }).click();
		const detail = page.getByRole('dialog', { name: short });
		const text = detail.getByText(title, { exact: true });
		await expect(text).toBeVisible();
		const hidden = await text.evaluate((node) => node.scrollWidth - node.clientWidth);
		expect(hidden).toBeLessThanOrEqual(1);
		const width = await page.evaluate(() => document.documentElement.scrollWidth);
		expect(width).toBeLessThanOrEqual(sizes[size].width);
	});
}
