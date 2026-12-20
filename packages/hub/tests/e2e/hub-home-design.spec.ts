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

/** Design details of the header dialogs that the screenshot matrix does not assert. */
test.setTimeout(60000);

async function home(page: Page, mode: 'default' | 'busy' | 'empty', width = 1440) {
	await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
	await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
	const fixture = await hubHomeFixture(page, mode);
	if (mode === 'default') fixture.snapshot.plans[0].project = 'Chief of Staff';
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
	await expect(composer.getByPlaceholder(/Add a task/)).toBeVisible();
	await page.evaluate(async () => {
		await document.fonts.ready;
		await Promise.all(Array.from(document.images, (image) => image.decode()));
	});
	await composer.evaluate((element) => element.scrollIntoView({ block: 'nearest' }));
	const actions = page.locator('.oh-actions button, .hd-launch, .hx-feedback-trigger');
	await expect(actions).toHaveCount(4);
	const tabs = page.locator('.hs-tabbar');
	const bottom = (await tabs.boundingBox())?.y ?? height;
	const field = (await composer.boundingBox())!;
	await expect(composer).toBeInViewport({ ratio: 1 });
	for (const button of await actions.all()) {
		const bounds = (await button.boundingBox())!;
		expect(bounds.y, 'Floating actions clear Add a task').toBeGreaterThanOrEqual(
			field.y + field.height
		);
		expect(bounds.y + bounds.height).toBeLessThanOrEqual(bottom);
		await expect(button).toBeInViewport({ ratio: 1 });
		await button.click({ trial: true });
	}
	await expect(page.locator('.hd-bar')).toHaveCount(1);
	expect((await page.locator('.hd-bar').boundingBox())!.width).toBeLessThan(width);
	if (process.env.TASKS_DONE_SHOT_DIR)
		await page.screenshot({ path: `${process.env.TASKS_DONE_SHOT_DIR}/tasks-shell-${width}.png` });
}

test('the main page buttons fit the phone tab bar', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await hubHomeFixture(page, 'default');
	await page.goto('/tasks');
	await expect(page.locator('.hd-launch')).toBeVisible({ timeout: 45000 });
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
	const computers = page.getByRole('list', { name: 'Computers' });
	await expect(computers).toBeVisible();
	const names = computers.locator('[data-field="title"]');
	await expect(names).toHaveCount(3);
	const cut = (all: Element[]) =>
		all.filter((name) => name.scrollWidth > name.clientWidth).map((name) => name.textContent);
	expect(await names.evaluateAll(cut)).toEqual([]);
	const heading = await page.getByRole('banner').boundingBox();
	const strip = page.getByRole('region', { name: 'Overall numbers' });
	const numbers = await strip.getByRole('button', { name: /Sessions/ }).boundingBox();
	expect(numbers!.y - heading!.y - heading!.height).toBeLessThanOrEqual(32);
});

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
