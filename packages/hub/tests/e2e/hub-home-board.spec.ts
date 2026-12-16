import { expect, test } from '../../../../test/support/browserTest';
import { cardPanel, column, needCards, showColumn } from './hub-home-click-through';
import { pullLink } from './hub-home-board-fixture';
import { boardHome, columns, noSidewaysScroll, sizes, titles } from './hub-home-board-page';
import { measureLargeHomeBoard } from '../../../../test/support/measureLargeHomeBoard';
import { captureNeedsYou } from './hub-home-capture';
import { backgroundLightness } from './hosted-home';

/** The Home board, drawn from made-up Tracker records that a synthetic linked Mac answers with. */
test.setTimeout(60000);

for (const scheme of ['light', 'dark'] as const) {
	test(`five columns with their counts sit side by side (desktop, ${scheme})`, async ({ page }) => {
		await boardHome(page, 'desktop', scheme);
		const boxes = [];
		for (const [name, total] of columns) {
			await expect(column(page, name).getByRole('heading', { name })).toBeVisible();
			await expect(column(page, name).locator('.hb-column-head .hb-count')).toHaveText(
				name === 'Done' ? `${total} this week` : String(total)
			);
			boxes.push((await column(page, name).boundingBox())!);
		}
		expect(new Set(boxes.map((box) => Math.round(box.y))).size).toBe(1);
		for (let index = 1; index < boxes.length; index++)
			expect(boxes[index].x).toBeGreaterThan(boxes[index - 1].x + boxes[index - 1].width);
		await expect(page.getByRole('group', { name: 'Show one column' })).toBeHidden();
		const lightness = await backgroundLightness(page);
		if (scheme === 'light') expect(lightness).toBeGreaterThan(0.85);
		else expect(lightness).toBeLessThan(0.2);
		if (scheme === 'dark') await captureNeedsYou(page, 'failed-retest-desktop');
		await expect(titles(page, 'Done')).toContainText([
			'Failed retest · Publish the sample seed list'
		]);
		await noSidewaysScroll(page, 1440);
	});

	test(`an iPhone switches between the five columns (${scheme})`, async ({ page }) => {
		await boardHome(page, 'phone', scheme);
		const picker = page.getByRole('group', { name: 'Show one column' });
		const segments = picker.getByRole('button');
		await expect(segments).toHaveText(
			columns.map(([name, total]) => new RegExp(`^\\s*${total}[\\s\\S]*${name}`))
		);
		// An open question is what the phone opens on, and its segment is the first one.
		await expect(segments.nth(0)).toHaveAttribute('aria-pressed', 'true');
		for (const [name, total] of columns) {
			await segments.filter({ hasText: name }).click();
			await expect(segments.filter({ hasText: name })).toHaveAttribute('aria-pressed', 'true');
			await expect(column(page, name)).toBeVisible();
			await expect(page.locator('.hb-column').filter({ visible: true })).toHaveCount(1);
			await expect(titles(page, name)).toHaveCount(total);
			await noSidewaysScroll(page, 390);
		}
		if (scheme === 'dark') await captureNeedsYou(page, 'failed-retest-phone');
		await expect(titles(page, 'Done')).toContainText([
			'Failed retest · Publish the sample seed list'
		]);
		const lightness = await backgroundLightness(page);
		if (scheme === 'light') expect(lightness).toBeGreaterThan(0.85);
		else expect(lightness).toBeLessThan(0.2);
	});
}

for (const size of ['desktop', 'phone'] as const)
	test(`a question is under Needs you and is answered in its side panel (${size})`, async ({
		page
	}) => {
		const title =
			'Pick the seed catalogue layout with the garden team before ordering printed labels and scheduling the volunteer training for every group this spring';
		const chats = await boardHome(page, size, 'dark', { legacyAskTitle: title });
		await showColumn(page, 'Needs you');
		await expect(titles(page, 'Needs you')).toHaveText([title]);
		const card = needCards(page);
		await expect(card).toContainText('Which layout should the catalogue open with?');
		const inline = card.getByRole('group', { name: 'Choose an answer' });
		await expect(inline.getByRole('button')).toHaveText([
			/Grid.*Recommended.*Shows every packet/s,
			/List.*One packet per row/s,
			/Other/
		]);
		await captureNeedsYou(page, `board-${size}`);
		await expect(card.getByRole('button', { name: /^Answer / })).toHaveCount(1);
		const trigger = card.getByRole('button', { name: 'Answer ' + title });
		const panel = cardPanel(page);
		const close = panel.getByRole('button', { name: 'Close viewer', exact: true });
		const background = () => card.evaluate((element) => getComputedStyle(element).backgroundColor);
		const resting = await background();
		await card.hover({ position: { x: 4, y: 4 } });
		const hovered = await background();
		expect(hovered).not.toBe(resting);
		await page.mouse.down();
		expect(await background()).not.toBe(hovered);
		await page.mouse.up();
		await expect(panel).toBeVisible();
		await captureNeedsYou(page, `answer-panel-${size}`);
		const heading = panel.getByRole('heading', { name: title, exact: true });
		await expect(heading).toHaveAttribute('title', title);
		await expect(heading).toHaveCSS('-webkit-line-clamp', '2');
		await close.click();
		await expect(trigger).toBeFocused();
		for (const key of ['Enter', 'Space']) {
			await trigger.press(key);
			await expect(panel).toBeVisible();
			await close.click();
			await expect(trigger).toBeFocused();
		}
		const question = card.getByText('Which layout should the catalogue open with?');
		await question.evaluate((text) => text.scrollIntoView({ block: 'center' }));
		const text = (await question.boundingBox())!;
		await page.mouse.click(text.x + text.width / 2, text.y + text.height / 2);
		await expect(panel).toBeVisible();
		const bounds = (await panel.boundingBox())!;
		expect(Math.round(bounds.x + bounds.width)).toBe(sizes[size].width);
		expect(Math.round(bounds.height)).toBe(sizes[size].height);
		await panel.getByRole('button', { name: /^List/ }).click();
		await expect.poll(() => chats.length).toBe(1);
		expect(chats[0]).toMatchObject({
			kind: 'answer',
			agentId: 'garden-app',
			itemId: 'catalogue',
			question: 'Which layout should the catalogue open with?',
			text: 'List',
			option: 2
		});
		await expect(panel).toHaveCount(0);
		await expect(needCards(page)).toHaveCount(0);
		await noSidewaysScroll(page, sizes[size].width);
	});

test('the project filter and the search narrow every column', async ({ page }) => {
	await boardHome(page, 'desktop');
	const chips = page.getByRole('group', { name: 'Filter by project' });
	await expect(chips.getByRole('button')).toHaveText([
		/All projects\s*11/,
		/garden-app\s*9/,
		/recipe-site\s*2/
	]);
	const counts = page.locator('.hb-column-head .hb-count');
	await chips.getByRole('button', { name: /recipe-site/ }).click();
	await expect(counts).toHaveText(['0', '1', '1', '0', '1 this week']);
	await chips.getByRole('button', { name: /All projects/ }).click();
	const search = page.getByRole('searchbox', { name: 'Search tasks' });
	await search.fill('CATALOGUE');
	await expect(counts).toHaveText(['1', '0', '0', '0', '0 this week']);
	await expect(column(page, 'Done')).toContainText('No matching tasks');
	await search.fill('');
	await expect(counts).toHaveText(['1', '7', '2', '1', '1 this week']);
});

for (const size of ['desktop', 'tablet', 'phone'] as const)
	test(`a long column reveals every card by scrolling (${size})`, async ({ page }) => {
		await boardHome(page, size === 'phone' ? 'phone' : 'desktop', 'dark', { extraTasks: 11 });
		if (size === 'tablet') await page.setViewportSize({ width: 920, height: 800 });
		await showColumn(page, 'To do');
		const todo = column(page, 'To do');
		const list = todo.getByRole('list', { name: 'To do tasks' });
		const cards = titles(page, 'To do');
		await expect(cards).toHaveCount(18);
		await expect(todo.getByRole('button', { name: /^Show .*more$/ })).toHaveCount(0);
		if (size !== 'phone') await list.scrollIntoViewIfNeeded();
		const heading = todo.getByRole('heading', { name: 'To do' });
		const before = size !== 'phone' ? await heading.boundingBox() : null;
		const pageTop = await page.evaluate(() => window.scrollY);
		await captureNeedsYou(page, `board-scroll-${size}-top`);
		if (size !== 'phone') {
			await list.press('End');
			await expect.poll(() => list.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
		}
		await cards.last().scrollIntoViewIfNeeded();
		await expect(cards.last()).toBeInViewport();
		if (size !== 'phone') {
			expect(await list.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
			expect(await heading.boundingBox()).toEqual(before);
			await expect(todo.locator('.hb-column-head .hb-count')).toHaveText('18');
		} else {
			expect(await list.evaluate((element) => element.scrollTop)).toBe(0);
			expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(pageTop);
		}
		await expect(todo).toContainText('Queued #12');
		await expect(todo).toContainText('Due passed');
		await captureNeedsYou(page, `board-scroll-${size}-last`);
	});

for (const size of ['desktop', 'phone'] as const)
	test(`a card opens its pull request and notes, then gets focus back (${size})`, async ({
		page
	}) => {
		await boardHome(page, size);
		await showColumn(page, 'In progress');
		const trigger = column(page, 'In progress').getByRole('button', {
			name: 'Build the watering calendar'
		});
		await trigger.click();
		const panel = cardPanel(page);
		await expect(panel.getByRole('link', { name: 'View PR #42' })).toHaveAttribute(
			'href',
			pullLink
		);
		await expect(panel).toContainText('Calendar grid is ready for review.');
		await expect(panel).not.toContainText('watchdog');
		await expect(panel).toContainText('Opus 5.5');
		await noSidewaysScroll(page, sizes[size].width);
		await panel.getByRole('button', { name: 'Close' }).click();
		await expect(panel).toHaveCount(0);
		await expect(trigger).toBeFocused();
		await showColumn(page, 'Done');
		await expect(column(page, 'Done')).toContainText('Merged');
		await expect(column(page, 'Done').getByRole('link', { name: 'PR #7' })).toBeVisible();
	});

test('an older Mac says which tasks the board leaves out', async ({ page }) => {
	await boardHome(page, 'phone', 'dark', { older: true });
	await expect(page.getByRole('status').filter({ hasText: 'tasks in motion' })).toContainText(
		/Done covers the last day.*Update Harness on your Mac/
	);
	await showColumn(page, 'Done');
	await expect(column(page, 'Done')).not.toContainText('this week');
	await noSidewaysScroll(page, 390);
});

for (const size of ['desktop', 'phone'] as const)
	test(`a 1,202-card column stays bounded and reaches the last task (${size})`, async ({
		page
	}) => {
		await boardHome(page, size, 'dark', { extraTasks: 1195 });
		await showColumn(page, 'To do');
		await measureLargeHomeBoard(page, `web-${size}`);
		await captureNeedsYou(page, `board-window-${size}-last`);
	});
