import { expect, test, type Page } from '../../../../test/support/browserTest';
import { cardPanel, column, needCards, showColumn } from './hub-home-click-through';
import { boardHome, noSidewaysScroll, sizes } from './hub-home-board-page';
import { captureNeedsYou } from './hub-home-capture';
import { canaryAsk } from '../../../../scripts/needs-you-canary/canaryAsk';
import {
	pressOptionScript,
	rowLabelsScript
} from '../../../../scripts/needs-you-canary/hubRowScripts';

/** The two kinds of cards in Blocked, drawn from made-up records a synthetic linked Mac answers with. */
test.setTimeout(60000);

const dependencyCards = (page: Page) =>
	column(page, 'Blocked').locator('.hb-card:not([data-needs])');

for (const size of ['desktop', 'phone'] as const)
	test(`Dependency cards show their blockers and questions show urgency (${size})`, async ({
		page
	}) => {
		const chats = await boardHome(page, size);
		await showColumn(page, 'Blocked');
		await expect(needCards(page).locator('.hb-urgent')).toHaveText(['Urgent']);
		const dependency = dependencyCards(page);
		await expect(dependency.locator('.hb-open')).toHaveText(['Connect the sample payment sandbox']);
		await expect(dependency.locator('.hb-reason')).toHaveText(
			'Waiting on the sample account from [ab12cd]'
		);
		await expect(page.locator('.hb-card:not([data-needs]) .hb-urgent')).toHaveCount(0);
		await expect(dependency.getByRole('button', { name: /^Answer / })).toHaveCount(0);
		await dependency.locator('.hb-open').click();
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
	test(`Blocked puts questions first and search finds later questions (${size})`, async ({
		page
	}) => {
		const recentCanary = canaryAsk({
			surface: 'web',
			release: 'sample',
			nonce: 'a0b1c2',
			expected: 2,
			byHand: false
		});
		const chats = await boardHome(page, size, 'dark', { questions: 30, recentCanary });
		await showColumn(page, 'Blocked');
		await expect(needCards(page).first()).toBeVisible();
		await expect(needCards(page).filter({ hasText: recentCanary.marker })).toHaveCount(0);
		await expect(column(page, 'Blocked').getByRole('button', { name: /more$/ })).toBeVisible();
		await expect(column(page, 'Blocked').locator('.hb-card').first()).toHaveAttribute(
			'data-needs',
			'true'
		);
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

test('all four phone segments keep their whole labels at 320px', async ({ page }) => {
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
