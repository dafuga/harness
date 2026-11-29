import { expect as baseExpect, test, type Page } from '../../../../test/support/browserTest';
import { captureHomeTop, captureNeedsYou } from './hub-home-capture';
import { cardPanel, column, needCards } from './hub-home-click-through';
import { recordedTracker, seedComputerWork } from '../../test/support/recordedTracker';
import {
	columnCount,
	expectComputerWorkload,
	expectLiveCards,
	expectLiveDisposition,
	expectNoSidewaysScroll,
	liveTitles,
	macAnswer,
	productionHome,
	seedLiveDisposition,
	taskCard
} from './hub-home-live-fixture';
import { chooseTheme } from '../../../../test/support/chooseTheme';
const expect = baseExpect.configure({ timeout: 20000 });
test.setTimeout(90000);
for (const [device, width, height] of [
	['desktop', 1440, 900],
	['phone', 390, 844],
	['tablet', 834, 1194],
	['desktop-dark', 1440, 900],
	['phone-light', 390, 844]
] as const) {
	test(`${device}: recorded Tracker jobs appear as cards on the board`, async ({ page }) => {
		const tracker = recordedTracker();
		await page.setViewportSize({ width, height });
		const remoteTitles = seedComputerWork(tracker);
		await chooseTheme(page, ['phone', 'desktop-dark'].includes(device) ? 'dark' : 'light');
		Object.assign(tracker.machines.find(({ node }) => node === 'harbor-mbp-2')!, {
			utilization: { actual: { cpu: 42, ram: 61 }, target: { cpu: 80, ram: 75 } }
		});
		const blockedTitle = seedLiveDisposition(tracker);
		const answer = await macAnswer(tracker);
		const requests = await productionHome(page, answer);
		await page.clock.setFixedTime(Date.parse(tracker.recordedAt));
		const navigation = await page.goto('/');

		const live = tracker.runs.filter((run) => run.state === 'running' && run.ended_at === null);
		await expect(page.getByRole('button', { name: /Sessions/ }).first()).toContainText(
			String(live.length)
		);
		await captureHomeTop(page, test.info().outputPath(`home-top-${device}.png`));
		await expectComputerWorkload(page, device, remoteTitles);
		if (process.env.TAKE_SCREENSHOT === 'true')
			await recordRendererMetrics(page, device, navigation?.request().timing().responseEnd);
		const chips = page.getByRole('group', { name: 'Filter by project' });
		const unfinished = answer.liveOverview!.board!.cards.filter((card) => card.column !== 'done');
		for (const project of new Set(unfinished.map((card) => card.project)))
			await expect(chips.getByRole('button', { name: new RegExp(`^${project} \\d`) })).toHaveCount(
				1
			);
		const group = page.getByRole('group', { name: 'Show one column' });
		if (await group.isVisible()) await group.getByRole('button', { name: /In progress/ }).click();
		const asked = (answer.openAsks ?? []).map((ask) => ask.itemId);
		const titles = liveTitles(tracker, asked);
		expect(titles.length).toBeGreaterThan(5);
		if (width === 390)
			await expect(group.getByRole('button', { name: /In progress/ })).toContainText(
				String(titles.length)
			);
		await expectLiveCards(page, tracker, titles);
		await captureNeedsYou(page, `board-live-${device}`);
		await expectLiveDisposition(page, blockedTitle);
		await expectNoSidewaysScroll(page, width);
		expect(requests.filter((entry) => entry.path === '/api/tracker-overview')).toEqual([]);
		expect(requests.filter((entry) => entry.method === 'PUT')).toEqual([]);
	});
}

async function recordRendererMetrics(page: Page, device: string, responseEndMs?: number) {
	const cdp = await page.context().newCDPSession(page);
	try {
		await cdp.send('Performance.enable');
		const { metrics } = await cdp.send('Performance.getMetrics');
		const usedHeap = metrics.find(({ name }) => name === 'JSHeapUsedSize');
		console.log(
			'Home renderer',
			device,
			JSON.stringify({ responseEndMs, pageHeapBytes: usedHeap?.value })
		);
	} finally {
		await cdp.detach();
	}
}

test('a paragraph-long title stays compact and opens full details on a phone', async ({ page }) => {
	const tracker = recordedTracker();
	const run = tracker.runs.find((entry) => entry.ended_at === null)!;
	const item = tracker.items.find((entry) => entry.id === run.item_id)!;
	item.title = 'A long recorded title that keeps going. '.repeat(12).trim();
	await page.setViewportSize({ width: 390, height: 844 });
	await productionHome(page, await macAnswer(tracker));
	await page.clock.setFixedTime(Date.parse(tracker.recordedAt));
	await page.goto('/');
	await page.getByRole('searchbox', { name: 'Search tasks' }).fill('A long recorded title');
	const trigger = column(page, 'In progress').getByRole('button', {
		name: item.title,
		exact: true
	});
	await expect(trigger).toBeVisible();
	// Two lines of the card's title, however long the title is.
	expect((await trigger.boundingBox())!.height).toBeLessThan(50);
	await trigger.focus();
	await trigger.press('Enter');
	const detail = cardPanel(page);
	await expect(detail.getByRole('heading', { name: item.title })).toBeVisible();
	await expect(detail).toContainText('Started');
	await captureNeedsYou(page, 'live-card-detail-phone', detail);
	await page.keyboard.press('Escape');
	await expect(detail).toBeHidden();
	await expect(trigger).toBeFocused();
	await expectNoSidewaysScroll(page, 390);
});

test('a change on the Mac shows within one turn, also while change notices are connected', async ({
	page
}) => {
	const tracker = recordedTracker();
	seedComputerWork(tracker);
	const computer = page
		.getByRole('list', { name: 'Computers' })
		.getByRole('button', { name: /^MacBook 2/ });
	const answer = await macAnswer(tracker);
	await page.routeWebSocket('**/api/sync/v1/live', () => {});
	const requests = await productionHome(page, answer, true);
	await page.clock.install();
	// The shared Home fixture freezes the date. This case needs time to advance with the timer.
	await page.clock.setSystemTime(Date.parse(tracker.recordedAt));
	await page.goto('/');
	const before = liveTitles(
		tracker,
		(answer.openAsks ?? []).map((ask) => ask.itemId)
	);
	await expect(columnCount(page, 'In progress')).toHaveText(String(before.length));
	await expect(page.getByRole('status', { name: 'Updates' })).toHaveText('Live');
	await expect(computer).toHaveAttribute('data-state', 'overloaded');
	const stored = () => requests.filter((entry) => entry.path === '/api/hub-home').length;
	const projects = () => requests.filter((entry) => entry.path === '/api/projects').length;
	const storedBefore = stored();
	const projectsBefore = projects();
	const item = tracker.items.find((entry) => entry.title === before[0])!;
	for (const run of tracker.runs.filter((run) => run.item_id === item.id && !run.ended_at)) {
		run.ended_at = Date.parse(tracker.recordedAt);
		run.state = 'finished';
		run.outcome = 'done';
	}
	item.status = 'done';
	item.updated_at = tracker.recordedAt;
	const reading = tracker.machines.find(({ node }) => node === 'harbor-mbp-2')!;
	reading.status = 'ok';
	reading.reasons = [];
	Object.assign(answer, await macAnswer(tracker));
	await page.clock.runFor(20_000);

	await expect(columnCount(page, 'In progress')).toHaveText(String(before.length - 1));
	await expect(computer).toHaveAttribute('data-state', 'ok');
	await expect(computer).not.toContainText('memory pressure is critical');
	await page.getByRole('searchbox', { name: 'Search tasks' }).fill(item.title);
	const card = taskCard(page, 'Done', item.title);
	await card.getByRole('button', { name: item.title, exact: true }).click();
	const detail = cardPanel(page);
	await expect(detail.getByText('Done', { exact: true })).toBeVisible();
	await detail.getByRole('button', { name: 'Close' }).click();
	await expect(page.getByRole('status', { name: 'Updates' })).toHaveText('Live');
	await captureNeedsYou(page, 'live-home-fallback');
	expect(stored(), 'stored Home is re-read on the first quiet live turn').toBe(storedBefore + 1);
	expect(projects(), 'projects are re-read on the first quiet live turn').toBe(projectsBefore + 1);
});

test('with no computer linked the board says so and shows no tasks', async ({ page }) => {
	await productionHome(page);
	await page.goto('/');
	await expect(page.getByRole('status').filter({ hasText: 'Connect your Mac' })).toBeVisible();
	await expect(page.locator('.hb-card')).toHaveCount(0);
});

test('a linked Mac is reported as not answering and Home recovers on the next turn', async ({
	page
}) => {
	const tracker = recordedTracker();
	const answer = await macAnswer(tracker);
	const { recordedAt } = tracker;
	answer.agents[0].messages = Array.from({ length: 21 }, (_, index) => ({
		id: `message-${index}`,
		text: index === 20 ? 'Current ask' : `Earlier message ${index}`,
		at: recordedAt,
		from: index === 20 ? 'agent' : 'you'
	}));
	answer.providers.quota = (['claude', 'codex'] as const).map((provider, index) => ({
		id: provider,
		provider,
		plan: null,
		account: null,
		readAt: recordedAt,
		limits: [{ id: 'weekly', label: 'Weekly', left: index ? 48 : 67, resetsAt: null }],
		credits: null,
		history: [],
		agents: []
	}));
	await productionHome(page, answer);
	await page.route(
		/\/api\/remote\/hosts\?linked=1$/,
		(route) =>
			route.fulfill({
				json: { computers: [{ hostId: 'a'.repeat(40), name: 'Desk Mac', online: false }] }
			}),
		{ times: 1 }
	);
	await page.setViewportSize({ width: 390, height: 844 });
	await page.clock.install({ time: new Date(recordedAt) });
	await page.goto('/');

	const alert = page.getByRole('status', { name: 'System alerts' });
	await expect(alert).toContainText('No linked computer answered');
	await expect(page.locator('.hb-card')).toHaveCount(0);
	await expectNoSidewaysScroll(page, 390);
	await page.clock.runFor(20_000);
	try {
		await expect(alert).toBeHidden();
		await expect(page.getByRole('status', { name: 'Home data freshness' })).toHaveText(/^As of /);
		const quota = page.getByRole('button', { name: 'Quota details' });
		await expect(quota).toContainText('67% left');
		await expect(quota).toContainText('48% left');
	} finally {
		await captureNeedsYou(page, 'linked-home-recovery');
	}
});

test('a Mac app without the overview is asked to update instead of showing a partial list', async ({
	page
}) => {
	const { liveOverview: _newer, ...older } = await macAnswer(recordedTracker());
	await productionHome(page, older);
	await page.goto('/');
	await expect(
		page.getByRole('status').filter({ hasText: 'Update Harness on your Mac' })
	).toBeVisible();
	await expect(page.locator('.hb-card:not([data-needs])')).toHaveCount(0);
});
