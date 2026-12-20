import { expect, test } from '../../../../test/support/browserTest';
import { pullLink } from './hub-home-board-fixture';
import * as board from './hub-home-board-page';
import { captureNeedsYou } from './hub-home-capture';
const { boardHome, columns, noSidewaysScroll, sizes, showColumn, titles } = board;

/** The Home board, drawn from made-up Tracker records that a synthetic linked Mac answers with. */
test.setTimeout(60000);

for (const scheme of ['light', 'dark'] as const) {
	test(`six columns with their counts sit side by side (desktop, ${scheme})`, async ({ page }) => {
		await boardHome(page, 'desktop', scheme);
		const boxes = [];
		for (const [name, total] of columns) {
			const header = board.taskColumn(page, name).locator('header');
			await expect(header).toBeVisible();
			await expect(header).toHaveText(name + total);
			await expect(titles(page, name)).toHaveCount(total);
			boxes.push((await board.taskColumn(page, name).boundingBox())!);
		}
		expect(new Set(boxes.map((box) => Math.round(box.y))).size).toBe(1);
		for (let index = 1; index < boxes.length; index++)
			expect(boxes[index].x).toBeGreaterThan(boxes[index - 1].x + boxes[index - 1].width);
		await expect(page.getByRole('group', { name: 'Task columns' })).toBeHidden();
		if (scheme === 'dark') await captureNeedsYou(page, 'failed-retest-desktop');
		await board.checkBoard(page, scheme);
		await noSidewaysScroll(page, 1440);
	});

	test(`an iPhone switches between the six columns (${scheme})`, async ({ page }) => {
		await boardHome(page, 'phone', scheme);
		const picker = page.getByRole('group', { name: 'Task columns' });
		const segments = picker.getByRole('button');
		await expect(segments).toHaveText(columns.map(([name, total]) => `${name} ${total}`));
		await expect(segments.nth(0)).toHaveAttribute('aria-pressed', 'true');
		for (const [name, total] of columns) {
			await segments.filter({ hasText: name }).click();
			await expect(segments.filter({ hasText: name })).toHaveAttribute('aria-pressed', 'true');
			await expect(board.taskColumn(page, name)).toBeVisible();
			await expect(board.visibleColumns(page)).toHaveCount(1);
			await expect(titles(page, name)).toHaveCount(total);
			await noSidewaysScroll(page, 390);
		}
		if (scheme === 'dark') await captureNeedsYou(page, 'failed-retest-phone');
		await board.checkBoard(page, scheme);
	});
}

for (const size of ['desktop', 'phone'] as const)
	test(`a question is under Needs you and is answered in its side panel (${size})`, async ({
		page
	}) => {
		const title =
			'Pick the seed catalogue layout with the garden team before ordering printed labels and scheduling the volunteer training for every group this spring';
		const chats = await boardHome(page, size, 'dark', { legacyAskTitle: title });
		const question = 'Which layout should the catalogue open with?';
		const card = board
			.taskColumn(page, 'Needs you')
			.getByRole('article')
			.filter({ has: page.getByRole('button', { name: title, exact: true }) });
		await expect(card).toBeVisible();
		await expect.soft(card).toContainText(question);
		await expect(card.getByRole('group', { name: 'Choose an answer' })).toHaveCount(0);
		await captureNeedsYou(page, `board-${size}`);
		const trigger = card.getByRole('button', { name: 'Choose', exact: true });
		await expect(trigger).toHaveCount(1);
		const panel = board.panel(page);
		await board.checkAnswerPanel(trigger, panel, title, size);
		await board.clickCardText(card, question);
		await expect(panel).toContainText(question);
		const bounds = (await panel.boundingBox())!;
		expect(Math.round(bounds.x + bounds.width)).toBe(sizes[size].width);
		expect(Math.round(bounds.height)).toBe(sizes[size].height);
		await panel.getByRole('button', { name: /^List/ }).click();
		await expect.poll(() => chats.length).toBe(1);
		expect(chats[0]).toMatchObject({
			kind: 'answer',
			agentId: 'garden-app',
			itemId: 'catalogue',
			question,
			text: 'List',
			option: 2
		});
		await expect(page.getByRole('status').filter({ hasText: 'Answer sent · List' })).toBeVisible();
		await expect(board.choices(page)).toHaveCount(0);
		await noSidewaysScroll(page, sizes[size].width);
	});

test('the project filter and the search narrow every column', async ({ page }) => {
	await boardHome(page, 'desktop');
	const chips = page.getByRole('group', { name: 'Projects' });
	await expect(chips.getByRole('button')).toHaveText(['All', 'garden-app', 'recipe-site']);
	const counts = board.visibleColumns(page).locator('header .n');
	await expect(page.getByRole('main')).toContainText('11 open across 2 projects');
	await chips.getByRole('button', { name: 'garden-app' }).click();
	await expect(page.getByRole('main')).toContainText('9 open in garden-app');
	await expect(counts).toHaveText(['6', '0', '1', '2', '0', '0']);
	await chips.getByRole('button', { name: 'recipe-site' }).click();
	await expect(page.getByRole('main')).toContainText('2 open in recipe-site');
	await expect(counts).toHaveText(['1', '0', '1', '0', '0', '1']);
	await chips.getByRole('button', { name: 'All' }).click();
	const search = board.search(page);
	await search.fill('CATALOGUE');
	await expect(counts).toHaveText(['1', '0', '0', '0', '0', '0']);
	await expect(board.taskColumn(page, 'Done')).toContainText('No match.');
	await search.clear();
	await expect(counts).toHaveText(columns.map(([, total]) => String(total)));
});

for (const size of ['desktop', 'tablet', 'phone'] as const)
	test(`a long column reveals every card by scrolling (${size})`, async ({ page }) => {
		await boardHome(page, size === 'phone' ? 'phone' : 'desktop', 'dark', { todoCount: 18 });
		if (size === 'tablet') await page.setViewportSize({ width: 920, height: 800 });
		const todo = await showColumn(page, 'To do');
		const list = todo.getByRole('list');
		const cards = titles(page, 'To do');
		await expect(cards).toHaveCount(18);
		await expect(todo.getByRole('button', { name: /^Show .*more$/ })).toHaveCount(0);
		if (size !== 'phone') await list.scrollIntoViewIfNeeded();
		const heading = todo.locator('header');
		const before = size !== 'phone' ? await heading.boundingBox() : null;
		const main = page.getByRole('main');
		const pageTop = await main.evaluate((e) => e.scrollTop);
		await captureNeedsYou(page, `board-scroll-${size}-top`);
		if (size !== 'phone') {
			await cards.first().press('End');
			await expect.poll(() => list.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
		}
		await cards.last().scrollIntoViewIfNeeded();
		await expect(cards.last()).toBeInViewport();
		if (size !== 'phone') {
			expect(await list.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
			expect(await heading.boundingBox()).toEqual(before);
			await expect(todo.locator('header .n')).toHaveText('18');
		} else {
			expect(await list.evaluate((element) => element.scrollTop)).toBe(0);
			expect(await main.evaluate((e) => e.scrollTop)).toBeGreaterThan(pageTop);
		}
		await expect
			.soft(todo.getByRole('article').filter({ hasText: 'Tidy the sample photo folder' }))
			.toContainText('Queued #12');
		await captureNeedsYou(page, `board-scroll-${size}-last`);
		const waiting = await showColumn(page, 'Waiting');
		await expect(waiting).toContainText('Sketch the planting guide');
		await expect
			.soft(waiting.getByRole('article').filter({ hasText: 'Sketch the planting guide' }))
			.toContainText('Due passed');
	});

for (const size of ['desktop', 'phone'] as const)
	test(`a card opens its pull request and notes, then gets focus back (${size})`, async ({
		page
	}) => {
		await boardHome(page, size);
		const progress = await showColumn(page, 'In progress');
		const trigger = progress.getByRole('button', { name: 'Build the watering calendar' });
		await trigger.click();
		const panel = board.panel(page);
		await expect
			.soft(panel.getByRole('link', { name: pullLink, exact: true }))
			.toHaveAttribute('href', pullLink);
		await expect(panel).toContainText('Calendar grid is ready for review.');
		await expect(panel).not.toContainText('watchdog');
		await expect(panel).toContainText('Opus 5.5');
		await noSidewaysScroll(page, sizes[size].width);
		await panel.getByRole('button', { name: 'Close' }).click();
		await expect(panel).toHaveCount(0);
		await expect(trigger).toBeFocused();
		const done = await showColumn(page, 'Done');
		await expect.soft(done).toContainText('Merged');
		await expect(done.getByRole('link', { name: 'PR #7' })).toBeVisible();
	});

test('an older Mac says which tasks the board leaves out', async ({ page }) => {
	await boardHome(page, 'phone', 'dark', { older: true });
	await expect
		.soft(page.getByRole('status').filter({ hasText: 'tasks in motion' }))
		.toContainText(/Done covers the last day.*Update Harness on your Mac/);
	const done = await showColumn(page, 'Done');
	await expect(done).not.toContainText('this week');
	await noSidewaysScroll(page, 390);
});

for (const size of ['desktop', 'phone'] as const)
	test(`a 1,202-card column stays bounded and reaches the last task (${size})`, async ({
		page
	}) => {
		await boardHome(page, size, 'dark', { todoCount: 1202 });
		const todo = await showColumn(page, 'To do');
		const cards = todo.locator('article');
		await expect(todo.locator('header .n')).toHaveText('1202');
		await expect(cards.first()).toBeVisible();
		const mountedFirst = await cards.count();
		expect.soft(mountedFirst).toBeLessThan(22);
		const search = board.search(page);
		await search.fill('no synthetic work matches this');
		await expect(cards).toHaveCount(0);
		const start = performance.now();
		await search.clear();
		await expect(cards.first()).toBeVisible({ timeout: 2000 });
		const refillMs = performance.now() - start;
		expect.soft(refillMs).toBeLessThan(2000);
		const scrollStart = performance.now();
		const scroller = size === 'phone' ? page.getByRole('main') : todo.getByRole('list');
		await scroller.evaluate((e) => (e.scrollTop = e.scrollHeight));
		const last = titles(page, 'To do').filter({ hasText: /^Check sample bed 1201$/ });
		await expect(last).toBeInViewport({ timeout: 2000 });
		const mountedLast = await cards.count();
		const scrollMs = performance.now() - scrollStart;
		expect.soft(scrollMs).toBeLessThan(2000);
		console.log({ size, mountedFirst, mountedLast, refillMs, scrollMs });
		expect.soft(mountedLast).toBeLessThan(22);
		await last.click();
		const panel = board.panel(page);
		await expect(panel.getByRole('heading', { name: 'Check sample bed 1201' })).toBeVisible();
		await panel.getByRole('button', { name: 'Close', exact: true }).click();
		await expect(last).toBeFocused();
		await captureNeedsYou(page, `board-window-${size}-last`);
	});
