import { expect, test, type Page } from '../../../../test/support/browserTest';
import { column } from './hub-home-click-through';
import {
	closeDialog,
	discussPlanCard,
	openDialog,
	openChiefDetails,
	openTasks,
	workspacePage
} from './hub-workspace-fixture';
import { hubHomeFixture } from './hub-home-fixture';
import { buildHomeLiveOverview } from '../../../reports/src/lib/projects-sessions/hub-home/homeLiveOverview';
import { readTrackerSources } from '../../../reports/src/lib/projects-sessions/project-overview/projectOverviewTracker';
import { recordedTracker, recordedTrackerFetch } from '../../test/support/recordedTracker';

/** Design details of the header dialogs that the screenshot matrix does not assert. */
test.setTimeout(60000);

for (const width of [320, 390, 430]) {
	test(`Home running captions clear floating actions at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 844 });
		await page.emulateMedia({ reducedMotion: 'reduce' });
		const { snapshot } = await hubHomeFixture(page, 'default');
		const tracker = recordedTracker();
		const sources = await readTrackerSources(recordedTrackerFetch(tracker), true);
		const liveOverview = buildHomeLiveOverview(sources, Date.parse(tracker.recordedAt));
		Object.assign(snapshot, { liveOverview });
		await page.goto('/');
		const list = page.getByRole('region', { name: 'Running now', exact: true });
		const caption = list.locator('.li button.t').first();
		await expect(caption).toBeVisible({ timeout: 15000 });
		await page.evaluate(() => document.fonts.ready.then(() => undefined));
		const dock = (await page.locator('.oh-actions').boundingBox())!;
		const text = (await caption.boundingBox())!;
		if (process.env.HOME_ROW_SHOTS)
			await page.screenshot({ path: `${process.env.HOME_ROW_SHOTS}/running-${width}.png` });
		const link = (await list.getByRole('button', { name: 'All agents' }).boundingBox())!;
		if (link.y + link.height > dock.y - 6)
			expect(link.x + link.width).toBeLessThanOrEqual(dock.x - 6);
		expect(text.width).toBeGreaterThan(100);
		expect(text.x + text.width).toBeLessThanOrEqual(dock.x - 6);
	});
}

async function home(page: Page, mode: 'default' | 'busy' | 'empty', width = 1440) {
	await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
	await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
	const fixture = await hubHomeFixture(page, mode);
	if (mode === 'default') {
		const chief = fixture.snapshot.agents.find((agent) => agent.id === 'cos');
		if (!chief?.itemId) throw new Error('Expected an assigned Chief of Staff session');
		fixture.snapshot.plans[0].id = chief.itemId;
	}
	// The shell reads the session and weekly limits by provider ID.
	for (const subscription of fixture.snapshot.providers.quota ?? []) {
		subscription.limits[0].id = 'session';
		subscription.limits[1].id = 'weekly';
	}
	await page.goto('/');
	await openTasks(page);
	return fixture;
}

async function quotaDetails(page: Page) {
	await workspacePage(page, 'Settings');
	return page.locator('[data-harness-component="settings-page"]');
}

test('an empty Home explains itself and offers one next step', async ({ page }) => {
	await home(page, 'empty');
	await expect(column(page, 'Needs you')).toContainText('Nothing needs you');
	for (const name of ['To do', 'In progress', 'Waiting', 'Paused', 'Done'] as const)
		await expect(page.getByRole('region', { name, exact: true })).toContainText('Empty.');
	await expect
		.soft(page.getByRole('link', { name: 'Connect a computer' }))
		.toHaveAttribute('href', '/downloads/Harness-mac-arm64.zip');
	await workspacePage(page, 'Plans');
	await expect(page.getByRole('region', { name: 'Plans' })).toContainText('No plans yet.');
	const projects = await openDialog(page, 'Projects');
	await expect
		.soft(projects.getByRole('link', { name: 'Manage projects' }))
		.toHaveAttribute('href', '/projects');
	await closeDialog(page);
	const quota = await openDialog(page, 'Quota');
	await expect(quota.getByText('Connect subscriptions in the Harness Mac app.')).toBeVisible();
	await expect(quota.getByRole('button', { name: /connect/i })).toHaveCount(0);
});

test('quota warnings and dialog summaries follow the design', async ({ page }) => {
	await home(page, 'default');
	await expect(
		page.getByRole('button', { name: 'Quota, 30% left, low', exact: true })
	).toBeVisible();
	const summary = await openDialog(page, 'Quota');
	await expect(summary.locator('.oq-reading')).toHaveCount(2);
	await expect(summary.locator('[data-low="true"]')).toHaveCount(1);
	await expect(summary.locator('.oq-reading').filter({ hasText: 'Codex' })).toContainText('18%');
	await closeDialog(page);
	const quota = await quotaDetails(page);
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
	await workspacePage(page, 'Plans');
	const plans = page.getByRole('region', { name: 'Plans' });
	await expect(plans.getByRole('status')).toHaveText('5 plans · 1 waiting for you');
	const cards = plans.locator('[data-harness-component="plan-card"]');
	await expect(cards.locator('[data-field="status"][data-status="done"]')).toHaveCount(1);
	await expect(cards.locator('[data-field="status"]:not([data-status="done"])')).toHaveCount(4);
	const projects = await openDialog(page, 'Projects');
	await expect.soft(projects.locator('.po-totals')).toHaveText(/^6 projects( · \d+ apps)?$/);
	await closeDialog(page);
	await workspacePage(page, 'Schedules');
	const scheduled = page.getByRole('main');
	await expect(scheduled.getByText(/^\d+ due now · \d+ coming up$/)).toBeVisible();
	await scheduled.getByRole('button', { name: 'Repeating jobs' }).click();
	await expect(scheduled.getByText(/^\d+ repeating jobs on · \d+ paused$/)).toBeVisible();
	await scheduled.getByRole('button', { name: 'Calendar', exact: true }).click();
	await expect(
		scheduled.getByText(/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d+ \w{3}$/).first()
	).toBeVisible();
});

test('an almost-out limit gets one callout with what, how much and the reset', async ({ page }) => {
	await home(page, 'busy');
	const details = await quotaDetails(page);
	const callout = details.locator('.hh-q-callout').filter({ hasText: '3% left' });
	await expect(callout).toHaveCount(1);
	await expect(callout).toContainText('Almost out');
	await expect(callout).toContainText(/Resets/);
	// A subscription with several low limits still raises only its worst one.
	for (const plan of await details.locator('.hh-q-plan').all())
		expect(await plan.locator('.hh-q-callout').count()).toBeLessThanOrEqual(1);
});

for (const width of [390, 1440]) {
	test(`Discuss opens the assigned agent from a plan at ${width}px`, async ({ page }) => {
		const fixture = await home(page, 'default', width);
		const opener = await discussPlanCard(page, fixture);
		await expect(page.getByRole('region', { name: 'Chat with Chief of Staff' })).toBeVisible();
		await closeDialog(page);
		await expect(opener).toBeFocused();
	});
}

test('the phone chat step names the agent in the dialog header', async ({ page }) => {
	await home(page, 'default', 390);
	await openChiefDetails(page);
	const chat = page.getByRole('dialog').filter({
		has: page.getByRole('heading', { name: 'Chief of Staff', exact: true })
	});
	await expect(chat.locator('.po-totals')).toHaveText(/Chat/);
	await chat.getByRole('button', { name: 'Back to agents' }).click();
	await expect(page.getByRole('dialog', { name: 'Agents', exact: true })).toBeVisible();
});

async function checkTaskActions(page: Page, width: number, height: number) {
	await page.setViewportSize({ width, height });
	const composer = page.locator('.opus-tasks .duet-composer:not(.reply)');
	await expect(composer).toHaveCount(0);
	await page.evaluate(async () => {
		await document.fonts.ready;
		await Promise.all(Array.from(document.images, (image) => image.decode()));
	});
	const actions = page.locator(
		'.oh-actions button:visible, .hd-launch:visible, .hx-feedback-trigger:visible'
	);
	await expect(actions).toHaveCount(2);
	const tabs = page.locator('.hs-tabbar');
	const bottom = (await tabs.boundingBox())?.y ?? height;
	for (const button of await actions.all()) {
		const bounds = (await button.boundingBox())!;
		expect(bounds.y + bounds.height).toBeLessThanOrEqual(bottom);
		await expect(button).toBeInViewport({ ratio: 1 });
		await button.click({ trial: true });
	}
	await expect(page.locator('.hd-bar')).toBeHidden();
	await expect(page.locator('.hx-feedback-trigger')).toBeHidden();
	if (process.env.TASKS_DONE_SHOT_DIR)
		await page.screenshot({ path: `${process.env.TASKS_DONE_SHOT_DIR}/tasks-shell-${width}.png` });
}

test('the main page buttons fit the phone tab bar', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await hubHomeFixture(page, 'default');
	await page.goto('/tasks');
	await expect(page.locator('.oh-actions')).toBeVisible({ timeout: 45000 });
	await checkTaskActions(page, 390, 844);
	await checkTaskActions(page, 768, 1024);
	await checkTaskActions(page, 1440, 900);
	await page.setViewportSize({ width: 390, height: 844 });
	const nav = page.getByRole('navigation', { name: 'Main tabs' });
	for (const name of [/^Home$/, /^Tasks/, /^Schedules/, /^Agents$/])
		await expect(nav.getByRole('button', { name })).toBeInViewport({ ratio: 1 });
	await expect(nav.getByText('More', { exact: true })).toBeInViewport({ ratio: 1 });
	expect(await nav.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
});

// Phone Home spacing and whole linked computer names are covered on Home and Settings
// by account-access.spec.ts. Tasks no longer owns the linked computer list.
test('Daniel can add a session he created so it is listed under Agents', async ({ page }) => {
	const fixture = await home(page, 'default');
	const [chief] = fixture.snapshot.agents;
	fixture.snapshot.agents.push({ ...chief, id: 'mine', name: 'mine', question: null });
	await page.reload();
	const opener = await openChiefDetails(page);
	const dialog = page.getByRole('dialog', { name: 'Agents', exact: true });
	await expect(dialog.getByRole('button', { name: /Chief of Staff/ }).first()).toBeVisible();
	await expect(dialog.getByRole('button', { name: /^mine/ })).toHaveCount(0);
	await dialog.getByLabel('Tracker agent of a session you created').fill('mine');
	await dialog.getByRole('button', { name: 'Add session' }).click();
	await expect(dialog.getByRole('button', { name: /^mine/ })).toBeVisible();
	await expect(dialog.getByRole('button', { name: 'Remove mine' })).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(opener).toBeFocused();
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
