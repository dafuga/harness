import { capture } from './hosted-home';
import { boardAnswer, boardClock, boardSample } from './hub-home-board-fixture';
import { linkedComputersFixture } from './linked-computers-fixture';
import { buildHomeLiveOverview } from '../../../reports/src/lib/projects-sessions/hub-home/homeLiveOverview';
import {
	buildHomeSnapshot,
	noProviders
} from '../../../reports/src/lib/projects-sessions/hub-home/homeTrackerProjection';
import { hubHomeFixture } from './hub-home-fixture';
import { PersonalMockStore } from '../../src/lib/projects-sessions/personalMockStore';
import { expect, test } from '../../../../test/support/browserTest';

test.setTimeout(90_000);

/** Like the prototype, the phone task list keeps running under the launchers and the tabs. */
test('the phone Tasks list runs under the bottom tabs', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await hubHomeFixture(page, 'default');
	await page.routeWebSocket('**/api/sync/v1/live', () => {});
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
	await linkedComputersFixture(page, snapshot, []);
	await page.goto('/tasks');
	const cards = page.locator('.opus-tasks .tc:visible');
	await expect(cards.nth(3)).toBeAttached({ timeout: 30000 });
	const tabs = (await page.getByRole('navigation', { name: 'Main tabs' }).boundingBox())!;
	const list = (await page.locator('.opus-tasks .page').boundingBox())!;
	expect(list.y + list.height).toBeGreaterThanOrEqual(page.viewportSize()!.height - 1);
	// The tab edge may land in the normal 9px gap between cards. Require a visible card
	// within one gap of the edge and another card (or the same one) continuing beneath it.
	const coverage = await page.evaluate((top) => {
		const hit = Array.from({ length: 10 }, (_, i) =>
			document.elementFromPoint(40, top - i - 1)?.closest('.tc')
		).some(Boolean);
		const crosses = [...document.querySelectorAll('.opus-tasks .tc')].some((card) => {
			const rect = card.getBoundingClientRect();
			return rect.top <= top && rect.bottom > top;
		});
		return { hit, crosses };
	}, tabs.y);
	expect(coverage).toEqual({ hit: true, crosses: true });
	// The last card still scrolls clear of the launchers and the tabs.
	await page.locator('.opus-tasks .page').evaluate((el) => el.scrollTo({ top: el.scrollHeight }));
	const last = (await cards.last().boundingBox())!;
	const launchers = (await page.locator('.oh-actions').boundingBox())!;
	expect(last.y + last.height).toBeLessThanOrEqual(launchers.y);
});

for (const mode of ['loading', 'unavailable'] as const) {
	test('Tasks recovers from ' + mode + ' without showing a false empty board', async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		const session = await hubHomeFixture(page, mode);
		await page.routeWebSocket('**/api/sync/v1/live', () => {});
		await page.goto('/?page=tasks');
		const tasks = page.locator('[data-part=TasksPage]');
		const retry = tasks.getByRole('button', { name: 'Try again' });
		if (mode === 'loading') await expect(tasks.locator('[aria-busy=true]')).toBeVisible();
		else await expect(retry).toBeVisible();
		await expect(tasks.locator('[data-part=TaskBoard]')).toHaveCount(0);
		session.release();
		if (mode === 'unavailable') await retry.click();
		await expect(tasks.locator('[data-part=TaskBoard]')).toBeVisible();
		await expect(tasks.locator('[aria-busy=true]')).toHaveCount(0);
		await expect(retry).toHaveCount(0);
	});
}

test('Tasks distinguishes a linked empty workspace from a connection request', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await hubHomeFixture(page, 'empty');
	await page.routeWebSocket('**/api/sync/v1/live', () => {});
	await page.route(/\/api\/remote\/hosts\?linked=1$/, (route) =>
		route.fulfill({
			json: { computers: [{ hostId: 'b'.repeat(40), name: 'Desk Mac', online: false }] }
		})
	);
	await page.goto('/?page=tasks');
	const tasks = page.locator('[data-part=TasksPage]');
	await expect(tasks.getByRole('heading', { name: 'No tasks yet' })).toBeVisible();
	await expect(tasks.getByRole('link', { name: 'Connect a computer' })).toHaveCount(0);
	await expect(tasks.getByText('Try again')).toHaveCount(0);
});

test('Tasks shows the model waiting for an answer on the matching card', async ({ page }) => {
	const { snapshot } = await hubHomeFixture(page, 'default');
	const { liveOverview, openAsks } = boardAnswer({});
	const question = liveOverview.board!.cards.find((card) => card.row.itemId === 'catalogue')!;
	question.row.model = 'gpt-6.3-astra';
	Object.assign(snapshot, { liveOverview, openAsks });
	await page.goto('/?page=tasks');
	const card = page.locator('[data-part="TaskCard"][data-task-id="catalogue"]');
	for (const width of [390, 834, 1440]) {
		await page.setViewportSize({ width, height: 900 });
		await expect(card).toContainText('Astra · needs you');
		await expect(card.getByRole('button', { name: 'Choose' })).toBeVisible();
		await capture(page, `tasks-model-${width}`);
	}
});
