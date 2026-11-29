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
				page
					.getByRole('group', { name: 'Show one column' })
					.getByRole('button', { name: /Blocked/ })
			).toHaveAccessibleName(/2 need you/);
		else await expect(needsYou(page).getByText(/2 need you/)).toBeVisible();
		await expect(rowOf(page, 'harbor')).toContainText(/waiting \d+[mhd].*Ship harbor\?/s);
		await expect(needsYou(page).getByRole('group', { name: 'Choose an answer' })).toHaveCount(0);
		await expect(needsYou(page).locator('input, textarea, select, form')).toHaveCount(0);
		await expect(rowOf(page, 'harbor').getByText('Merges and releases.')).toHaveCount(0);
		await expect(rowOf(page, 'harbor').getByText('Waits a day.')).toHaveCount(0);
		const widths = await page.evaluate(() => [
			document.documentElement.scrollWidth,
			window.innerWidth
		]);
		expect(widths[0]).toBeLessThanOrEqual(widths[1]);
		await captureNeedsYou(page, `hub-home-needs-you-${size}`);
		const panel = await openAsk(page, 'harbor');
		const choices = panel.getByRole('group', { name: 'Choose an answer' }).getByRole('button');
		await expect(choices).toHaveText([/Ship harbor now.*Recommended/s, /Hold harbor/, /Other/]);
		await expectAnswerGrid(choices, size === 'phone');
		await page.keyboard.press('Escape');
		await expect(panel).toHaveCount(0);
		await expect(rowOf(page, 'harbor').getByRole('button', { name: /^Answer / })).toBeFocused();
		await page.goto('/?view=needs-you');
		await expect(page.getByRole('heading', { name: 'Needs you', exact: true })).toBeVisible();
		const listed = page.getByRole('region', { name: /^Blocked - needs you/ });
		await expect(listed.getByRole('button', { name: 'Talk to Chief of Staff' })).toHaveCount(2);
		await expect(page.getByRole('region', { name: 'Agents', exact: true })).toHaveCount(0);
		await captureNeedsYou(page, `hub-needs-you-page-${size}`);
		await page.getByRole('link', { name: 'Home', exact: true }).click();
		await showColumn(page, 'Blocked');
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

/** Hold the next Home read across a reload without delaying sign-in. */
async function holdHome(page: Page) {
	let release = () => {};
	const waiting = new Promise<void>((resolve) => (release = resolve));
	await page.route('**/api/hub-home', async (route) => {
		await waiting;
		await route.fallback();
	});
	return release;
}

test('a tapped choice is checked against live Home after restoring a cached ask', async ({
	page
}) => {
	const fixture = await needsYouHome(page, 'desktop', 'two-asks');
	const release = await holdHome(page);
	await page.reload({ waitUntil: 'domcontentloaded' });
	await showColumn(page, 'Blocked');
	const marker = page.getByRole('status', { name: 'Home data freshness' });
	await expect(marker).toHaveText('Updating…');
	await captureNeedsYou(page, 'hub-home-cached');
	const viewport = page.viewportSize()!;
	await page.setViewportSize({ width: 390, height: 844 });
	await showColumn(page, 'Blocked');
	await expect(rowOf(page, 'harbor')).toBeVisible();
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
	const navigation = page.getByRole('navigation', { name: 'Pages', exact: true });
	expect(
		await navigation.evaluate(({ scrollWidth, clientWidth }) => scrollWidth <= clientWidth)
	).toBe(true);
	await captureNeedsYou(page, 'hub-home-cached-phone');
	await page.setViewportSize(viewport);
	const choice = (await openAsk(page, 'harbor')).getByRole('button', { name: /Hold harbor/ });
	await choice.click();
	expect(fixture.sent).toHaveLength(0);
	const harbor = fixture.snapshot.agents.find(({ id }) => id === 'harbor')!;
	harbor.question = 'Review harbor again?';
	release();
	await expect(rowOf(page, 'harbor')).toContainText('Review harbor again?');
	await expect(marker).toBeEmpty();
	expect(fixture.sent).toHaveLength(0);
	await page.keyboard.press('Escape');
	await openAsk(page, 'harbor');
	await choice.click();
	await expect.poll(() => fixture.sent.length).toBe(1);
	expect(fixture.sent[0]).toMatchObject({ agentId: 'harbor', kind: 'answer', option: 2 });
});

test('sign-out clears Home cache and another account cannot restore it', async ({ page }) => {
	const fixture = await needsYouHome(page, 'desktop', 'two-asks');
	const owner = fixture.state.actor;
	const release = await holdHome(page);
	try {
		fixture.state.actor = { ...owner, id: 'fixture-other-account', name: 'Other account' };
		await page.reload({ waitUntil: 'domcontentloaded' });
		const account = page.getByRole('button', { name: 'Account', exact: true });
		await expect(account).toContainText('Other account');
		await expect(page.getByText('Ship harbor?', { exact: true })).toHaveCount(0);

		fixture.state.actor = owner;
		await page.reload({ waitUntil: 'domcontentloaded' });
		await expect(account).toContainText(owner.name);
		await expect(rowOf(page, 'harbor')).toContainText('Ship harbor?');
		await account.click();
		await page.getByRole('button', { name: 'Sign out', exact: true }).click();
		await expect(account).toHaveCount(0);

		fixture.state.signedIn = true;
		await page.reload({ waitUntil: 'domcontentloaded' });
		await expect(account).toContainText(owner.name);
		await expect(page.getByText('Ship harbor?', { exact: true })).toHaveCount(0);
	} finally {
		release();
	}
});

test('closing the chat returns focus to the card that asked', async ({ page }) => {
	await needsYouHome(page, 'desktop', 'two-asks');
	await talk(page, 'harbor');
	await widget(page).getByRole('textbox', { name: 'Message Chief of Staff' }).click();
	await page.keyboard.press('Escape');
	await expect(widget(page)).toHaveCount(0);
	await expect(rowOf(page, 'harbor').getByRole('button', { name: /^Answer / })).toBeFocused();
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
	await expect(hold).toBeDisabled();
	const whileSending = await harbor.getByRole('status').allTextContents();
	release();
	await expect.poll(() => fixture.sent.length).toBe(1);
	expect(fixture.sent[0]).toMatchObject({
		itemId: 'item-harbor',
		kind: 'answer',
		question: 'Ship harbor?',
		text: 'Hold harbor',
		option: 2
	});
	await harbor
		.getByRole('status')
		.filter({ hasText: /refused|not sent/i })
		.waitFor();
	await captureNeedsYou(page, 'hub-answer-refused-phone', harbor);
	expect(whileSending.join(' ')).toContain('Sending answer');
	await expect(harbor.getByRole('status')).toContainText('Check the latest question');
	await expect(hold).toBeEnabled();
	result = 'sent';
	await hold.click();
	await expect(harbor.getByRole('status')).toContainText('Answer sent');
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
