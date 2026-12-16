import { expect, test } from '../../../../test/support/browserTest';
import { needsYouHome } from './hub-home-fixture';
import type { Locator } from '@playwright/test';
import { captureNeedsYou } from './hub-home-capture';
import {
	cardPanel,
	needCards,
	needsYou,
	openAsk,
	openBrowserViewer,
	rowOf,
	showColumn,
	talk,
	widget
} from './hub-home-click-through';

test.setTimeout(60000);
for (const size of ['desktop', 'tablet', 'phone'] as const) {
	test(`Home asks go to Chief of Staff without an Agents modal (${size})`, async ({ page }) => {
		const fixture = await needsYouHome(page, size, 'two-asks');
		const rows = needCards(page);
		if (size === 'phone')
			await expect(
				page.getByRole('group', { name: 'Show one column' }).getByRole('button').first()
			).toHaveText(/^\s*2\s*Needs you\s*$/);
		else await expect(needsYou(page).locator('.hb-column-head .hb-count')).toHaveText('2');
		await expect(rowOf(page, 'harbor')).toContainText(/waiting \d+[mhd].*Ship harbor\?/s);
		await expect(needsYou(page).getByRole('group', { name: 'Choose an answer' })).toHaveCount(2);
		await expect(needsYou(page).locator('input, textarea, select, form')).toHaveCount(0);
		await expect(rowOf(page, 'harbor').getByText('Merges and releases.')).toBeVisible();
		await expect(rowOf(page, 'harbor').getByText('Waits a day.')).toBeVisible();
		const widths = await page.evaluate(() => [
			document.documentElement.scrollWidth,
			window.innerWidth
		]);
		expect(widths[0]).toBeLessThanOrEqual(widths[1]);
		await captureNeedsYou(page, `hub-home-needs-you-${size}`);
		fixture.snapshot.agents[0].question =
			'Take over the MB2 browser? https://browser-viewer.novaylo.com/';
		await page.reload();
		await showColumn(page, 'Needs you');
		await openBrowserViewer(page, size);
		const panel = await openAsk(page, 'harbor');
		const choices = panel.getByRole('group', { name: 'Choose an answer' }).getByRole('button');
		await expect(choices).toHaveText([/Ship harbor now.*Recommended/s, /Hold harbor/, /Other/]);
		await expect(choices).toContainText([
			'Merges and releases.',
			'Waits a day.',
			'Write a different answer.'
		]);
		await expectAnswerGrid(choices, size === 'phone');
		await page.keyboard.press('Escape');
		await expect(panel).toHaveCount(0);
		await expect(rowOf(page, 'harbor').getByRole('button', { name: /^Answer / })).toBeFocused();
		fixture.snapshot.agents[0].question = 'Approve the Nudge production window, Sat 09:00?';
		await page.goto('/?view=needs-you');
		await expect(page).toHaveURL('/?page=tasks', { timeout: 45_000 });
		const listed = needsYou(page);
		await expect(rows).toHaveCount(2);
		await expect(page.getByRole('region', { name: /^Blocked - needs you/ })).toHaveCount(0);
		await expect(listed.getByText('Recommended', { exact: true })).toHaveCount(2);
		const question = rowOf(page, 'harbor');
		await question.evaluate((card) => card.scrollIntoView({ block: 'center' }));
		await expect(question.getByText('Recommended', { exact: true })).toBeInViewport();
		await captureNeedsYou(page, `hub-tasks-questions-${size}`);
		for (const agent of fixture.snapshot.agents) {
			for (const option of agent.options ?? []) {
				await expect(listed.getByText(option.effect, { exact: true })).toBeVisible();
			}
		}
		await expect(listed.getByText('Write a different answer.')).toHaveCount(2);
		expect(await listed.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
		let resume = () => {};
		const pending = new Promise<void>((resolve) => (resume = resolve));
		await page.route(
			'**/api/hub-home/chat',
			async (route) => {
				await pending;
				await route.fulfill({ json: { id: route.request().postDataJSON().id, status: 'refused' } });
			},
			{ times: 1 }
		);
		const hold = listed.getByRole('button', { name: /Hold harbor/ });
		await hold.click();
		try {
			await expect(listed.getByText('Ship harbor?')).toHaveCount(0);
		} finally {
			resume();
		}
		await expect(hold).toBeEnabled();
		await expect(listed.getByRole('status')).toContainText('Answer not sent');
		await expect(cardPanel(page)).toHaveCount(0);
		await expect(widget(page)).toHaveCount(0);
		await expect(rows).toHaveCount(2);

		await talk(page, 'harbor');
		const chat = widget(page);
		await expect(page.getByRole('dialog', { name: 'Agents', exact: true })).toHaveCount(0);
		await expect(chat).toBeVisible();
		await expect(cardPanel(page)).toHaveCount(0);
		if (size !== 'phone') await expect(page.locator('dialog:modal')).toHaveCount(0);
		const latest = chat.getByRole('region', { name: 'harbor needs you' });
		await expect(latest.getByText('Ship harbor?')).toBeVisible();
		await expect(latest.getByText('Merges and releases.')).toBeVisible();
		await expect(
			latest.getByRole('button', { name: /Ship harbor now.*Recommended/s })
		).toBeVisible();
		await expect(latest.getByRole('button', { name: /Other/ })).toBeVisible();
		await expect(chat.getByRole('textbox', { name: 'Message Chief of Staff' })).toBeVisible();
		await captureNeedsYou(page, `hub-chat-ask-${size}`);
		await expectAnswerGrid(
			latest.getByRole('group', { name: 'Choose an answer' }).getByRole('button'),
			size === 'phone'
		);

		await latest.getByRole('button', { name: /Other/ }).click();
		const modal = page.getByRole('dialog', { name: 'Other answer' });
		const field = modal.getByRole('textbox', { name: 'Your answer' });
		await expect(field).toBeFocused();
		await expect(modal.getByRole('button', { name: 'Send answer' })).toBeDisabled();
		await field.fill('Ship it Friday,\nafter the freeze.');
		await captureNeedsYou(page, `hub-other-modal-${size}`);
		await page.keyboard.press('Escape');
		await expect(modal).toBeHidden();
		await expect(chat).toBeVisible();
		expect(fixture.sent).toHaveLength(0);
		await chat.getByRole('textbox', { name: 'Message Chief of Staff' }).fill('What are the risks?');
		await chat.getByRole('button', { name: 'Send', exact: true }).click();
		await expect
			.poll(() => fixture.sent[0])
			.toMatchObject({
				agentId: 'cos',
				kind: 'message',
				text: expect.stringMatching(/What are the risks\?.*[\s\S]*item-harbor[\s\S]*Ship harbor\?/)
			});
		await latest.getByRole('button', { name: /Other/ }).click();
		await field.fill('Ship it Friday,\nafter the freeze.');
		await modal.getByRole('button', { name: 'Send answer' }).click();
		await expect.poll(() => fixture.sent.length).toBe(2);
		expect(fixture.sent[1]).toMatchObject({
			agentId: 'harbor',
			itemId: 'item-harbor',
			kind: 'answer',
			question: 'Ship harbor?',
			text: 'Ship it Friday,\nafter the freeze.'
		});
		expect(fixture.sent[1]).not.toHaveProperty('option');
	});
}

test('closing the chat returns focus to the card that asked', async ({ page }) => {
	await needsYouHome(page, 'desktop', 'two-asks');
	await talk(page, 'harbor');
	await widget(page).getByRole('textbox', { name: 'Message Chief of Staff' }).click();
	await page.keyboard.press('Escape');
	await expect(widget(page)).toHaveCount(0);
	await expect(rowOf(page, 'harbor').getByRole('button', { name: /^Answer / })).toBeFocused();
});

async function expectAnswerGrid(choices: Locator, phone: boolean) {
	const tiles = await choices.evaluateAll((buttons) =>
		buttons.map((button) => {
			const { x, y, width } = button.getBoundingClientRect();
			return { x, y, width: Math.round(width) };
		})
	);
	const [first, second] = tiles;
	expect.soft(second.y === first.y, 'Answer tiles share a row above phone widths').toBe(!phone);
	expect.soft(second.x === first.x, 'Phone answer tiles share a column').toBe(phone);
	expect
		.soft(
			tiles.map(({ width }) => width),
			'Answer tiles have equal widths'
		)
		.toEqual(tiles.map(() => first.width));
}
