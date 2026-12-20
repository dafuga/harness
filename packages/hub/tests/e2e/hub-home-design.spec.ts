import { expect, test, type Page } from '../../../../test/support/browserTest';
import { column } from './hub-home-click-through';
import { discussPlan, openTasks, workspaceDialog } from './hub-workspace-fixture';
import { hubHomeFixture } from './hub-home-fixture';

/** Design details of the header dialogs that the screenshot matrix does not assert. */
test.setTimeout(60000);

async function home(page: Page, mode: 'default' | 'busy' | 'empty', width = 1440) {
	await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
	await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
	const fixture = await hubHomeFixture(page, mode);
	if (mode === 'default') fixture.snapshot.plans[0].project = 'Chief of Staff';
	await page.goto('/');
	await openTasks(page);
	await expect(page.getByRole('region', { name: 'Agents', exact: true })).toBeVisible();
	return fixture;
}

async function openDialog(page: Page, title: 'Quota' | 'Plans' | 'Scheduled' | 'Projects') {
	if (title === 'Quota') {
		await openTasks(page);
		await page.getByRole('button', { name: 'Quota details' }).click();
	} else await workspaceDialog(page, title);
	const dialog = page.getByRole('dialog', { name: title, exact: true });
	await expect(dialog).toBeVisible();
	return dialog;
}

async function closeDialog(page: Page) {
	await page.keyboard.press('Escape');
	await expect(page.getByRole('dialog')).toHaveCount(0);
}

test('an empty Home explains itself and offers one next step', async ({ page }) => {
	await home(page, 'empty');
	await expect(column(page, 'Needs you')).toContainText('Nothing needs you');
	for (const name of ['To do', 'In progress', 'Waiting', 'Done'] as const)
		await expect(column(page, name)).toContainText('Nothing here');
	await expect(page.getByRole('link', { name: 'Connect a computer' })).toHaveAttribute(
		'href',
		'/downloads/Harness-mac-arm64.zip'
	);
	const plans = await openDialog(page, 'Plans');
	await expect(plans.getByText('No plans are on the Tracker.')).toBeVisible();
	await closeDialog(page);
	const projects = await openDialog(page, 'Projects');
	await expect(projects.getByRole('link', { name: 'Open projects' })).toHaveAttribute(
		'href',
		'/projects'
	);
	await closeDialog(page);
	const quota = await openDialog(page, 'Quota');
	await expect(quota.getByText('Connect subscriptions in the Harness Mac app.')).toBeVisible();
	await expect(quota.getByRole('button', { name: /connect/i })).toHaveCount(0);
});

test('quota warnings and dialog summaries follow the design', async ({ page }) => {
	await home(page, 'default');
	await expect(page.getByRole('button', { name: 'Quota details' })).toContainText('Low · 18% left');
	const quota = await openDialog(page, 'Quota');
	await expect(quota.getByText('2 subscriptions · 1 running low', { exact: true })).toBeVisible();
	const claude = quota.getByRole('region', { name: 'Claude Code' });
	await expect(claude.getByText('OK', { exact: true })).toBeVisible();
	const [pill, head] = await Promise.all([
		claude.getByText('OK', { exact: true }).boundingBox(),
		claude.locator('.hh-q-sub-head').boundingBox()
	]);
	expect(head!.x + head!.width - (pill!.x + pill!.width)).toBeLessThan(24);
	await expect(
		quota.getByRole('region', { name: 'Codex' }).getByText('Low', { exact: true }).first()
	).toBeVisible();
	await expect(quota.getByText('Add a subscription', { exact: true })).toBeVisible();
	await expect(quota.getByText(/^Resets \w{3} \d\d:\d\d · in \d+d \d+h$/).first()).toBeVisible();
	await expect(quota.getByText(/^5-hour: \d+% left, resets \d\d:\d\d$/).first()).toBeVisible();
	await closeDialog(page);
	const summaries = [
		['Plans', '4 open · 1 done'],
		['Scheduled', /^\d+ upcoming · \d+ repea(t|ts|ting)/],
		['Projects', /^6 projects( · \d+ apps)?$/]
	] as const;
	for (const [title, summary] of summaries) {
		const dialog = await openDialog(page, title);
		await expect(dialog.locator('.po-totals')).toHaveText(summary);
		await closeDialog(page);
	}
	const scheduled = await openDialog(page, 'Scheduled');
	await expect(
		scheduled.getByText(/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d+ \w{3}$/).first()
	).toBeVisible();
});

test('an almost-out limit gets one callout with what, how much and the reset', async ({ page }) => {
	await home(page, 'busy');
	const dialog = await openDialog(page, 'Quota');
	const callout = dialog.locator('.hh-q-callout').filter({ hasText: '3% left' });
	await expect(callout).toHaveCount(1);
	await expect(callout).toContainText('Almost out');
	await expect(callout).toContainText(/Resets/);
	// A subscription with several low limits still raises only its worst one.
	for (const plan of await dialog.locator('.hh-q-plan').all())
		expect(await plan.locator('.hh-q-callout').count()).toBeLessThanOrEqual(1);
});

test('the phone chat step names the agent in the dialog header', async ({ page }) => {
	const fixture = await home(page, 'default', 390);
	await discussPlan(page, fixture);
	const chat = page.getByRole('dialog').filter({
		has: page.getByRole('heading', { name: 'Chief of Staff', exact: true })
	});
	await expect(chat.locator('.po-totals')).toHaveText(/Chat/);
	await chat.getByRole('button', { name: 'Back to agents' }).click();
	await expect(page.getByRole('dialog', { name: 'Agents', exact: true })).toBeVisible();
});

test('the main page buttons fit the phone tab bar', async ({ page }) => {
	await home(page, 'default', 390);
	const nav = page.getByRole('navigation', { name: 'Main tabs' });
	for (const name of [/^Home$/, /^Tasks/, /^Reminders/, /^Agents$/])
		await expect(nav.getByRole('button', { name })).toBeInViewport({ ratio: 1 });
	await expect(nav.getByText('More', { exact: true })).toBeInViewport({ ratio: 1 });
	expect(await nav.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
});

test('an iPhone shows each computer name whole, with no hole above the numbers', async ({
	page
}) => {
	const fixture = await home(page, 'default', 390);
	const { overview } = fixture.snapshot;
	if (overview.status !== 'ready') throw new Error('Expected Tracker work');
	const [machine] = overview.machines;
	const nodes = ['daniel-primary-mbp', 'harbor-mbp-2', 'grok-box'];
	overview.machines = nodes.map((name) => ({ ...machine, name }));
	await page.reload();
	await openTasks(page);
	const names = page.getByRole('list', { name: 'Computers' }).locator('.hb-meter-head strong');
	await expect(names).toHaveCount(3);
	const cut = (all: Element[]) =>
		all.filter((name) => name.scrollWidth > name.clientWidth).map((name) => name.textContent);
	expect(await names.evaluateAll(cut)).toEqual([]);
	const hole = await page.evaluate(() => {
		const heading = document.querySelector('.hs-page-head')!.getBoundingClientRect();
		const numbers = document.querySelector('.hb-stat')!.getBoundingClientRect();
		return numbers.top - heading.bottom;
	});
	expect(hole).toBeLessThanOrEqual(32);
});

test('Daniel can add a session he created so it is listed under Agents', async ({ page }) => {
	const fixture = await home(page, 'default');
	const [chief] = fixture.snapshot.agents;
	fixture.snapshot.agents.push({ ...chief, id: 'mine', name: 'mine', question: null });
	await page.reload();
	await discussPlan(page, fixture);
	const dialog = page.getByRole('dialog', { name: 'Agents', exact: true });
	await expect(dialog.getByRole('button', { name: /Chief of Staff/ }).first()).toBeVisible();
	await expect(dialog.getByRole('button', { name: /^mine/ })).toHaveCount(0);
	await dialog.getByLabel('Tracker agent of a session you created').fill('mine');
	await dialog.getByRole('button', { name: 'Add session' }).click();
	await expect(dialog.getByRole('button', { name: /^mine/ })).toBeVisible();
	await expect(dialog.getByRole('button', { name: 'Remove mine' })).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(page.getByRole('button', { name: 'Open plans', exact: true })).toBeFocused();
});

for (const width of [390, 768, 1440]) {
	test(`Home Needs you keeps the action beside long asks at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 844 });
		await page.emulateMedia({ reducedMotion: 'reduce' });
		const { snapshot } = await hubHomeFixture(page, 'default');
		const agent = snapshot.agents[0];
		const title =
			'Review the release plan for ' + 'all supported devices and browsers '.repeat(6) + 'today';
		const question =
			'Can we proceed after reviewing ' +
			'the outstanding checks and their results '.repeat(9) +
			'on Friday?';
		agent.task = title;
		agent.question = question;
		agent.model = 'Opus';
		await page.goto('/');
		const group = page.getByRole('region', { name: 'Needs you', exact: true });
		const open = group.getByRole('button', { name: title });
		await expect(open).toBeVisible({ timeout: 15000 });
		await page.evaluate(async () => {
			await document.fonts.ready;
			await Promise.all(
				[...document.images].filter((i) => i.getClientRects().length).map((i) => i.decode())
			);
			await new Promise<void>((resolve) =>
				requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
			);
		});
		if (process.env.HOME_ROW_SHOTS)
			await page.screenshot({
				path: `${process.env.HOME_ROW_SHOTS}/home-${width}.png`,
				animations: 'disabled'
			});
		await expect(open).toHaveAccessibleName(title + ' ' + agent.name + ' · Opus');
		await expect(group).not.toContainText(question);
		const answer = group.getByRole('button', { name: 'Answer', exact: true }).first();
		const caption = (await open.boundingBox())!;
		const action = (await answer.boundingBox())!;
		expect(caption.height).toBeLessThan(80);
		expect(action.x).toBeGreaterThanOrEqual(caption.x + caption.width);
		expect(action.x + action.width).toBeLessThanOrEqual(width);
		expect(Math.abs(action.y + action.height / 2 - caption.y - caption.height / 2)).toBeLessThan(2);
		await open.press('Enter');
		const detail = page.getByRole('region', { name: agent.name + ' needs you' });
		await expect(detail).toBeVisible();
		await expect(detail).toContainText(question);
	});
}
