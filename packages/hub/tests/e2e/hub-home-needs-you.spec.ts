import { expect, test, type Page } from '../../../../test/support/browserTest';
import { needsYouHome } from './hub-home-fixture';
import { liveNeedsYouHome, recordAnswerMotion } from './hub-home-answer-motion';
import { captureNeedsYou } from './hub-home-capture';
import {
	cardPanel,
	expectAnswerDialogs,
	expectAnswerGrid,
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

for (const size of ['desktop', 'tablet', 'phone'] as const)
	test(`Tasks questions accept direct answers and protect sensitive choices (${size})`, async ({
		page
	}) => {
		const fixture = await needsYouHome(page, size, 'two-asks');
		const chief = rowOf(page, 'Chief of Staff');
		const approve = chief.getByRole('button', { name: /Approve Saturday/ });
		await approve.click();
		const confirm = page.getByRole('dialog', { name: 'Confirm answer' });
		await expect(confirm).toContainText('Approve Saturday 09:00');
		await captureNeedsYou(page, `tasks-confirm-${size}`);
		await confirm.getByRole('button', { name: 'Cancel' }).click();
		await expect(approve).toBeFocused();
		await chief.getByRole('button', { name: /Other…/ }).click();
		const other = page.getByRole('dialog', { name: 'Other answer' });
		await expect(other.getByRole('textbox', { name: 'Your answer' })).toBeFocused();
		await expect(needsYou(page).locator('textarea, form')).toHaveCount(0);
		await captureNeedsYou(page, `tasks-other-${size}`);
		await page.keyboard.press('Escape');
		await expect(other).toBeHidden();
		expect(fixture.sent).toHaveLength(0);
		const harbor = rowOf(page, 'harbor');
		await harbor.getByRole('button', { name: /Ship harbor now.*Recommended/s }).click();
		await expect.poll(() => fixture.sent.length).toBe(1);
		expect(fixture.sent[0]).toMatchObject({
			kind: 'answer',
			itemId: 'item-harbor',
			question: 'Ship harbor?',
			option: 1,
			text: 'Ship harbor now'
		});
		await expect(harbor).toHaveCount(0);
		await expect(cardPanel(page)).toHaveCount(0);
		await expect(widget(page)).toHaveCount(0);
		await approve.click();
		await confirm.getByRole('button', { name: 'Confirm answer' }).click();
		await expect.poll(() => fixture.sent.length).toBe(2);
		expect(fixture.sent[1]).toMatchObject({
			kind: 'answer',
			confirmed: true,
			text: 'Approve Saturday 09:00'
		});
		await expect(chief).toHaveCount(0);
	});

test('closing the chat returns focus to the card that asked', async ({ page }) => {
	await needsYouHome(page, 'desktop', 'two-asks');
	await talk(page, 'harbor');
	await widget(page).getByRole('textbox', { name: 'Message Chief of Staff' }).click();
	await page.keyboard.press('Escape');
	await expect(widget(page)).toHaveCount(0);
	await expect(rowOf(page, 'harbor').getByRole('button', { name: /^Answer / })).toBeFocused();
});

test('double-clicking Send answer cannot confirm a deploy answer', async ({ page }) => {
	const fixture = await needsYouHome(page, 'desktop', 'two-asks');
	const panel = await openAsk(page, 'Chief of Staff');
	await panel.getByRole('button', { name: /^Other…/ }).click();
	const modal = page.getByRole('dialog', { name: 'Other answer' });
	const field = modal.getByRole('textbox', { name: 'Your answer' });
	const send = modal.getByRole('button', { name: 'Send answer' });
	const confirm = modal.getByRole('button', { name: 'Confirm answer' });
	await field.fill('Wait until Friday.');
	await send.dblclick();
	await expect(confirm).toBeVisible();
	expect(fixture.sent).toHaveLength(0);
	await modal.getByRole('button', { name: 'Edit' }).click();
	await field.fill('Wait until Monday.');
	await send.click();
	await expect(confirm).toBeVisible();
	await expect(modal).toContainText('Wait until Monday.');
	expect(fixture.sent).toHaveLength(0);
	await confirm.click();
	await expect.poll(() => fixture.sent.length).toBe(1);
	expect(fixture.sent[0]).toMatchObject({ text: 'Wait until Monday.', confirmed: true });
});

test('a written answer to a deploy question is sent only after its confirm step', async ({
	page
}) => {
	const fixture = await needsYouHome(page, 'desktop', 'two-asks');
	const panel = rowOf(page, 'Chief of Staff');
	await panel.getByRole('button', { name: /^Other…/ }).click();
	const modal = page.getByRole('dialog', { name: 'Other answer' });
	await modal.getByRole('textbox', { name: 'Your answer' }).fill('Sunday instead.');
	await modal.getByRole('button', { name: 'Send answer' }).click();
	const confirm = modal.getByRole('button', { name: 'Confirm answer' });
	await expect(confirm).toBeVisible();
	expect(fixture.sent).toHaveLength(0);
	await confirm.click();
	await expect.poll(() => fixture.sent.length).toBe(1);
	expect(fixture.sent[0]).toMatchObject({
		kind: 'answer',
		text: 'Sunday instead.',
		confirmed: true
	});
	expect(fixture.sent[0]).not.toHaveProperty('option');
});

test('a choice tapped in a card panel answers that ask without opening the chat', async ({
	page
}) => {
	const fixture = await needsYouHome(page, 'phone', 'two-asks');
	let result = 'refused';
	let release = () => {};
	const pending = new Promise<void>((resolve) => (release = resolve));
	await page.route('**/api/hub-home/chat', async (route) => {
		await pending;
		await route.fallback();
	});
	await page.route('**/api/hub-home/chat?*', (route) =>
		route.fulfill({
			json: { id: new URL(route.request().url()).searchParams.get('id'), status: result }
		})
	);
	const harbor = await openAsk(page, 'harbor');
	const hold = harbor.getByRole('button', { name: /Hold harbor/ });
	await hold.click();
	try {
		await expect(harbor).toHaveCount(0);
		await expect(rowOf(page, 'harbor')).toHaveCount(0);
	} finally {
		release();
	}
	await expect.poll(() => fixture.sent.length).toBe(1);
	expect(fixture.sent[0]).toMatchObject({
		itemId: 'item-harbor',
		kind: 'answer',
		question: 'Ship harbor?',
		text: 'Hold harbor',
		option: 2
	});
	await openAsk(page, 'harbor');
	await harbor
		.getByRole('status')
		.filter({ hasText: /refused|not sent/i })
		.waitFor();
	await captureNeedsYou(page, 'hub-answer-refused-phone', harbor);
	await expect(harbor.getByRole('status')).toContainText('Check the latest question');
	await expect(hold).toBeEnabled();
	result = 'sent';
	await hold.click();
	await expect(harbor).toHaveCount(0);
	await expect(rowOf(page, 'harbor')).toHaveCount(0);
	await expect(widget(page)).toHaveCount(0);
	await page.keyboard.press('Escape');
	await expect(cardPanel(page)).toHaveCount(0);
	// The answered card has no Answer button left, so focus lands on the Needs you number.
	await expect(page.getByRole('button', { name: /Need you/ })).toBeFocused();
	const reflagged = fixture.snapshot.agents.find((agent) => agent.id === 'harbor')!;
	reflagged.since = new Date(Date.parse(reflagged.since) + 1000).toISOString();
	// The question asked again comes back with the next reading, ready to answer.
	await expect(rowOf(page, 'harbor')).toHaveCount(1, { timeout: 25_000 });
	await expect(
		(await openAsk(page, 'harbor')).getByRole('button', { name: /Hold harbor/ })
	).toBeEnabled();
	await page.keyboard.press('Escape');
	await expectAnswerDialogs(page, await openAsk(page, 'Chief of Staff'), {
		confirm: 'hub-home-confirm-phone',
		other: 'hub-home-other-phone'
	});
	expect(fixture.sent).toHaveLength(2);
});

for (const size of ['desktop', 'tablet', 'phone'] as const)
	test(`a choice tapped during a live change answers that ask (${size})`, async ({ page }) => {
		const fixture = await liveNeedsYouHome(page, size);
		const panel = await openAsk(page, 'harbor');
		await recordAnswerMotion(page, panel, size, fixture.refresh);
		await expect.poll(() => fixture.sent.length).toBe(1);
		expect(fixture.sent[0]).toMatchObject({
			itemId: 'item-harbor',
			kind: 'answer',
			question: 'Ship harbor?',
			text: 'Hold harbor',
			option: 2
		});
		await expect(widget(page)).toHaveCount(0);
		await page.keyboard.press('Escape');
		await expect(cardPanel(page)).toHaveCount(0);
		await expectAnswerDialogs(page, await openAsk(page, 'Chief of Staff'), {
			confirm: `hub-motion-confirm-${size}`,
			other: `hub-motion-other-${size}`
		});
		expect(fixture.sent).toHaveLength(1);
	});
