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
