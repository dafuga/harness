import { expect, test, type Page } from '../../../../test/support/browserTest';
import { cardPanel, column, needCards, showColumn } from './hub-home-click-through';
import { boardHome, noSidewaysScroll, sizes } from './hub-home-board-page';
import { captureNeedsYou } from './hub-home-capture';
import { canaryAsk } from '../../../../scripts/needs-you-canary/canaryAsk';
import {
	pressOptionScript,
	rowLabelsScript
} from '../../../../scripts/needs-you-canary/hubRowScripts';

/** The Needs you and Waiting columns, drawn from made-up records a synthetic linked Mac answers with. */
test.setTimeout(60000);

const titles = (page: Page, name: 'Needs you' | 'Waiting') =>
	column(page, name).locator('.hb-open');

for (const size of ['desktop', 'phone'] as const)
	test(`Waiting says what it waits on, and only Needs you says Urgent (${size})`, async ({
		page
	}) => {
		const chats = await boardHome(page, size);
		await showColumn(page, 'Needs you');
		await expect(column(page, 'Needs you').locator('.hb-urgent')).toHaveText(['Urgent']);
		await showColumn(page, 'Waiting');
		await expect(titles(page, 'Waiting')).toHaveText(['Connect the sample payment sandbox']);
		await expect(column(page, 'Waiting').locator('.hb-reason')).toHaveText(
			'Waiting on the sample account from [ab12cd]'
		);
		await expect(page.locator('.hb-card:not([data-needs]) .hb-urgent')).toHaveCount(0);
		await expect(column(page, 'Waiting').getByRole('button', { name: /^Answer / })).toHaveCount(0);
		await titles(page, 'Waiting').click();
		const panel = cardPanel(page);
		await expect(panel).toContainText('Waiting on the sample account from [ab12cd]');
		await expect(panel).toContainText('Draft is ready; waiting on the sample account');
		await expect(panel).not.toContainText('Blocked');
		const question = 'Which layout should the catalogue open with?';
		expect(await page.evaluate(rowLabelsScript('the sample account'))).toBeNull();
		expect(await page.evaluate(pressOptionScript(question, 'List'))).toBe(false);
		await panel.getByRole('button', { name: 'Close viewer' }).click();
		await page.goto('/');
		await expect(page.locator('.hs-shell')).toHaveAttribute('data-page', 'home');
		const readChoices = () => page.evaluate<string[] | null>(rowLabelsScript(question));
		try {
			await expect.poll(readChoices).toEqual(expect.arrayContaining(['Grid', 'List']));
		} finally {
			await captureNeedsYou(page, `canary-board-${size}`);
		}
		expect(await page.evaluate(pressOptionScript('the sample account', 'List'))).toBe(false);
		expect(await page.evaluate(pressOptionScript(question, 'List'))).toBe(true);
		await expect
			.poll(() => chats)
			.toMatchObject([{ kind: 'answer', itemId: 'catalogue', option: 2, text: 'List' }]);
		await noSidewaysScroll(page, sizes[size].width);
	});

for (const size of ['desktop', 'phone'] as const)
	test(`Needs you is first and never cut short (${size})`, async ({ page }) => {
		const recentCanary = canaryAsk({
			surface: 'web',
			release: 'sample',
			nonce: 'a0b1c2',
			expected: 2,
			byHand: false
		});
		const chats = await boardHome(page, size, 'dark', { questions: 30, recentCanary });
		await showColumn(page, 'Needs you');
		await expect(needCards(page).first()).toBeVisible();
		await expect(needCards(page).filter({ hasText: recentCanary.marker })).toHaveCount(0);
		await expect(column(page, 'Needs you').getByRole('button', { name: /more$/ })).toHaveCount(0);
		await expect(page.locator('.hb-column').first()).toHaveAttribute('data-column', 'needs');
		try {
			await expect
				.poll(() => page.evaluate(rowLabelsScript(recentCanary.marker)))
				.toEqual(expect.arrayContaining(recentCanary.labels));
		} finally {
			await captureNeedsYou(page, `canary-long-board-${size}`);
		}
		expect(await page.evaluate(pressOptionScript(recentCanary.marker, 'Canary B'))).toBe(true);
		await expect
			.poll(() => chats)
			.toMatchObject([{ kind: 'answer', itemId: 'catalogue', option: 2, text: 'Canary B' }]);
		await noSidewaysScroll(page, sizes[size].width);
	});

/** Words cut off inside their own box, which a page-wide scroll check cannot see. */
const clipped = (page: Page, selector: string) =>
	page
		.locator(selector)
		.filter({ visible: true })
		.evaluateAll((elements) =>
			elements
				.filter(
					(element) =>
						element.scrollWidth > element.clientWidth + 1 ||
						element.scrollHeight > element.clientHeight + 1
				)
				.map((element) => element.textContent?.trim())
		);

for (const width of [1440, 1180])
	test(`the words that say what a card needs are whole at ${width}px`, async ({ page }) => {
		await boardHome(page, 'desktop');
		await page.setViewportSize({ width, height: 900 });
		expect(await clipped(page, '.hb-card[data-needs] .hb-project')).toEqual([]);
		expect(await clipped(page, '.hb-card[data-needs] .hb-line')).toEqual([]);
		expect(await clipped(page, '.hb-card .hb-reason .hb-line')).toEqual([]);
	});

test('all five phone segments keep their whole labels at 320px', async ({ page }) => {
	await boardHome(page, 'phone');
	await page.setViewportSize({ width: 320, height: 720 });
	const picker = page.getByRole('group', { name: 'Show one column' });
	expect(await clipped(page, '.hb-segment')).toEqual([]);
	const boxes = await picker.getByRole('button').evaluateAll((buttons) =>
		buttons.map((button) => {
			const text = button.querySelectorAll(':scope > :last-child')[0].getBoundingClientRect();
			const own = button.getBoundingClientRect();
			return { inside: text.left >= own.left - 0.5 && text.right <= own.right + 0.5 };
		})
	);
	expect(boxes.every((box) => box.inside)).toBe(true);
});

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

if (process.env.HUB_TASKS_VIDEO === '1') {
	test.use({ video: { mode: 'on', size: { width: 1440, height: 1200 } } });
	test('Tasks answer walkthrough', async ({ page }) => {
		const directory = process.env.HEADLESS_RUN_ARTIFACTS;
		if (!directory) throw new Error('The Tasks walkthrough requires a recording directory.');
		const chats = await boardHome(page, 'desktop');
		await page.setViewportSize({ width: 1440, height: 1200 });
		await expect(page.getByText('MOCK', { exact: true })).toBeInViewport();
		const card = needCards(page);
		const grid = card.getByRole('button', { name: /Grid.*Recommended/s });
		await expect(grid).toBeInViewport();
		await grid.hover();
		await new Promise((resolve) => setTimeout(resolve, 7000));
		await card.getByRole('button', { name: /Other…/ }).click();
		const field = page.getByRole('textbox', { name: 'Your answer' });
		await field.fill('Group the seed packets by planting season.');
		await new Promise((resolve) => setTimeout(resolve, 6000));
		await page.keyboard.press('Escape');
		await grid.hover();
		await new Promise((resolve) => setTimeout(resolve, 4000));
		await grid.click();
		await expect.poll(() => chats).toMatchObject([{ kind: 'answer', option: 1, text: 'Grid' }]);
		await expect(card).toHaveCount(0);
		await new Promise((resolve) => setTimeout(resolve, 5000));
		const video = page.video()!;
		await page.close();
		await video.saveAs(directory + '/feature-delivery.webm');
	});
}
