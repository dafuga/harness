import { boardClock, boardSample } from './hub-home-board-fixture';
import { linkedComputersFixture } from './linked-computers-fixture';
import { buildHomeLiveOverview } from '../../../reports/src/lib/projects-sessions/hub-home/homeLiveOverview';
import {
	buildHomeSnapshot,
	noProviders
} from '../../../reports/src/lib/projects-sessions/hub-home/homeTrackerProjection';
import { hubHomeFixture } from './hub-home-fixture';
import { PersonalMockStore } from '../../src/lib/projects-sessions/personalMockStore';
import { expect, test, type Page } from '../../../../test/support/browserTest';

test.setTimeout(90_000);

const SHOT_DIR = process.env.TASKS_DONE_SHOT_DIR;

const VIEWPORTS = [
	{ name: 'desktop', width: 1440, height: 900, split: true },
	{ name: 'tablet', width: 768, height: 1024, split: false },
	{ name: 'mobile', width: 390, height: 844, split: false }
] as const;

async function captureScope(page: Page, name: string) {
	if (!SHOT_DIR) return;
	await page.evaluate(async () => {
		await document.fonts.ready;
		await Promise.all(
			[...document.images].filter((img) => img.getClientRects().length).map((img) => img.decode())
		);
	});
	await page.screenshot({
		path: `${SHOT_DIR}/tasks-${name}.png`,
		animations: 'disabled',
		fullPage: true
	});
}

async function checkBoardSizing(page: Page, phone: boolean) {
	const board = page.locator('.opus-tasks');
	const projects = board.getByRole('group', { name: 'Projects' });
	const columns = board.getByRole('group', { name: 'Task columns' });
	for (const row of phone ? [projects, columns] : [projects]) {
		await expect(row).toHaveCSS('gap', '6px');
		for (const active of [false, true]) {
			const chip = row.locator(active ? '.chip.on' : '.chip:not(.on)').first();
			await expect(chip).toBeVisible();
			await expect(chip).toHaveCSS('font-size', '13px');
			await expect(chip).toHaveCSS('font-weight', active ? '650' : '550');
			await expect(chip).toHaveCSS('padding', '6px 12px');
			if (phone) await expect(chip).toHaveCSS('min-height', '42px');
		}
	}
	const card = board.locator('.tc:visible').first();
	await expect(card.locator('.ttl')).toHaveCSS('font-size', '14px');
	await expect(card.locator('.pill')).toHaveCSS('font-size', '12px');
	const label = board.locator('.tc .pill').filter({ hasText: /^Work$/ });
	expect.soft(await label.first().evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
	const header = board.locator('.col header').first();
	if (phone) {
		await expect(header).toBeHidden();
		const search = board.getByPlaceholder('Find a task');
		await expect(search).toHaveCSS('font-size', '16px');
		expect(await search.evaluate((el) => el.clientWidth)).toBeGreaterThanOrEqual(108);
		await expect(board.locator('.find')).toHaveCSS('height', '44px');
		await expect(board.locator('[data-scope="work"]')).toHaveCSS('min-width', '44px');
		expect(await board.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
	} else {
		await expect(header).toBeVisible();
		await expect(header).toHaveCSS('font-size', '14px');
		await expect(header).toHaveCSS('font-weight', '650');
		await expect(header).toHaveCSS('padding', '12px 12px 8px');
	}
}

async function checkScopedBoard(page: Page, viewport: string) {
	const fixture = await hubHomeFixture(page, 'default');
	const snapshot = new PersonalMockStore().snapshot();
	const title = 'Reply to Camille about the January visit';
	const work = 'Review the Atlas build';
	const workReply = snapshot.replyTasks[1];
	workReply.agentId = 'atlas';
	workReply.title = work;
	snapshot.drafts.find((d) => d.id === workReply.draftId)!.agentId = 'atlas';
	await page.route('**/api/hub-personal', (route) => route.fulfill({ json: snapshot }));
	await page.goto('/tasks');
	const board = page.locator('[data-harness-component="tasks-page"]');
	await expect(page.getByText('MOCK', { exact: true })).toBeVisible({ timeout: 15000 });
	await expect(board.getByText(title).first()).toBeVisible({ timeout: 15000 });
	await expect(board.getByText(work).first()).toBeVisible();
	await board.locator('[data-scope="work"]').click();
	await expect(board.getByText(title)).toHaveCount(0);
	await expect(board.getByText(work).first()).toBeVisible();
	await expect(board.getByPlaceholder(/Add a task/)).toHaveCount(0);
	await checkBoardSizing(page, viewport === 'mobile');
	await captureScope(page, 'work-' + viewport);
	if (viewport === 'mobile') {
		await page.setViewportSize({ width: 320, height: 700 });
		await checkBoardSizing(page, true);
		expect(await board.locator('.head').evaluate((el) => el.clientHeight)).toBeLessThanOrEqual(112);
		await captureScope(page, 'work-narrow');
		await page.setViewportSize({ width: 390, height: 844 });
	}
	await board.locator('[data-scope="personal"]').click();
	await expect(board.getByText(work)).toHaveCount(0);
	await expect(board.getByPlaceholder(/Add a task/)).toHaveCount(0);
	await expect(board.getByText(title).first()).toBeVisible();
	await captureScope(page, 'personal-' + viewport);
	await board.getByRole('button', { name: title }).click();
	const reply = board.getByPlaceholder('Reply to task');
	await expect(board.getByRole('heading', { name: title })).toBeVisible();
	await expect(reply).toHaveCount(0);
	await board.getByRole('button', { name: 'Back to tasks' }).click();
	await expect(reply).toHaveCount(0);
	await board.locator('[data-scope="work"]').click();
	await expect(board.getByText(title)).toHaveCount(0);
	await expect(board.getByText(work).first()).toBeVisible();
	expect(fixture.sent).toEqual([]);
}

for (const vp of VIEWPORTS) {
	test(`Tasks shows Done only on Ready-for-you rows and keeps Reply (${vp.name})`, async ({
		page
	}) => {
		const errors: string[] = [];
		page.on('console', (msg) => {
			if (msg.type() === 'error') errors.push(msg.text());
		});
		page.on('pageerror', (err) => errors.push(err.message));

		await page.setViewportSize({ width: vp.width, height: vp.height });
		await page.goto('/tasks?demo=1');
		await expect(page.getByRole('heading', { name: 'All tasks', exact: true })).toBeVisible({
			timeout: 45000
		});

		// Done button shows only on the two "Ready for you" tasks.
		await expect(page.locator('.duet-done-btn')).toHaveCount(2);
		for (const title of ['Review Explore dark screenshots', 'Confirm dentist appointment']) {
			const readyRow = page.locator('.duet-row', { hasText: title });
			await expect(readyRow).toBeVisible();
			await expect(readyRow.locator('.duet-done-btn')).toHaveCount(1);
		}

		for (const title of [
			'Approve Duet Tasks rollout',
			'Rebuild Atlas search page for speed',
			'Renew Cedar staging certificate'
		]) {
			const row = page.locator('.duet-row', { hasText: title });
			await expect(row).toBeVisible();
			await expect(row.locator('.duet-done-btn')).toHaveCount(0);
		}

		// No horizontal overflow.
		const overflow = await page.evaluate(
			() => document.documentElement.scrollWidth - document.documentElement.clientWidth
		);
		expect(overflow).toBeLessThanOrEqual(1);

		await captureScope(page, 'duet-done-' + vp.name);

		// Open a Working task: no Done button in detail pane, Reply to task stays visible.
		await page
			.locator('.duet-row-main', { hasText: 'Rebuild Atlas search page for speed' })
			.click();
		await expect(page.locator('.duet-detail-done')).toHaveCount(0);
		await expect(page.getByPlaceholder('Reply to task')).toBeVisible();

		await checkScopedBoard(page, vp.name);
		expect(errors).toEqual([]);
	});
}

for (const { width, height } of VIEWPORTS) {
	test(`Work composer isolates project drafts and sends one linked task at ${width}`, async ({
		page
	}) => {
		await page.setViewportSize({ width, height });
		const fixture = await hubHomeFixture(page, 'default');
		const workspace = new PersonalMockStore().snapshot();
		await page.route('**/api/hub-personal', (r) =>
			r.fulfill({ json: { ...workspace, scope: 'work' } })
		);
		await page.route('**/api/hub-home', (r) =>
			r.fulfill({ json: { granted: true, snapshot: null, live: true } })
		);
		const sources = boardSample();
		const snapshot = {
			...buildHomeSnapshot(sources, noProviders, boardClock),
			liveOverview: buildHomeLiveOverview(sources, boardClock)
		};
		const writes: unknown[] = [];
		await linkedComputersFixture(page, snapshot, writes);
		await page.goto('/tasks');
		const board = page.locator('.opus-tasks');
		const projects = board.getByRole('group', { name: 'Projects' });
		const garden = projects.getByRole('button', { name: 'garden-app', exact: true });
		await expect(garden).toBeVisible({ timeout: 30000 });
		const compose = board.getByPlaceholder(/Add a task/);
		await expect(compose).toHaveCount(0);
		await garden.click();
		await expect(compose).toHaveCount(0);
		await board.getByRole('button', { name: 'New task', exact: true }).click();
		await compose.fill('Review the watering calendar');
		await projects.getByRole('button', { name: 'recipe-site', exact: true }).click();
		await expect(compose).toHaveValue('');
		await garden.click();
		await expect(compose).toHaveValue('Review the watering calendar');
		await compose.press('Enter');
		await expect(compose).toHaveValue('');
		expect(writes).toEqual([
			expect.objectContaining({
				kind: 'task-create',
				project: 'garden-app',
				text: 'Review the watering calendar',
				itemId: 'new:work'
			})
		]);
		expect(fixture.sent).toEqual([]);
	});
}
