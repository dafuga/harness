import { chooseTheme } from '../../../../test/support/chooseTheme';
import { boardAnswer } from './hub-home-board-fixture';
import { hubHomeFixture } from './hub-home-fixture';
import { capture } from './hosted-home';
import { readFile } from 'node:fs/promises';
import { expect, test } from '../../../../test/support/browserTest';
import { design, mockAskDesign, openAskDesign } from './hub-home-ask-design';
import { attachment, chatWithSpec, pixel, shot } from './hub-home-view-spec-fixture';

/**
 * "View spec" in the asking session's chat. The committed document is made up. To prove a real
 * private spec, name a local copy in SPEC_PROOF_FILE and keep SCREENSHOT_DIR outside the
 * repository: neither the text nor its pictures belong in it.
 */
test.setTimeout(90000);

for (const size of ['desktop', 'phone'] as const) {
	test(`View spec reads the document beside the answer choices (${size})`, async ({ page }) => {
		const { fixture, outside, proof } = await chatWithSpec(page, size);
		const open = page
			.getByRole('dialog', { name: 'Chief of Staff', exact: true })
			.getByRole('button', { name: /View spec/ });
		await expect(open).toContainText(`PR ${attachment.pr}`);
		await shot(page, `hub-chat-view-spec-${size}`);
		await open.click();

		const modal = page.getByRole('dialog', { name: new RegExp(attachment.title) });
		const document = modal.getByRole('region', { name: 'Document' });
		await expect(document.getByRole('heading', { level: 1 })).toBeVisible();
		await expect(document.getByRole('table').first()).toBeVisible();
		await expect(document.locator('.spec-diagram svg').first()).toBeVisible({ timeout: 30000 });
		await expect(document.locator('[data-diagram="failed"]')).toHaveCount(0);
		await expect(document.locator('code.language-mermaid')).toHaveCount(0, { timeout: 30000 });

		const answers = modal.getByRole('region', { name: 'Answer' });
		await expect(answers.getByRole('button', { name: /Approve and start/ })).toBeInViewport();
		await expect(answers.getByRole('button', { name: /Other/ })).toBeAttached();
		// Wide tables and diagrams scroll inside themselves; the document never scrolls sideways.
		const sideways = await document.evaluate((el) => el.scrollWidth - el.clientWidth);
		expect(sideways).toBeLessThanOrEqual(1);
		await shot(page, `hub-view-spec-${size}`);

		await document.locator('table').first().scrollIntoViewIfNeeded();
		await shot(page, `hub-view-spec-table-${size}`);
		await document.locator('.spec-diagram').first().scrollIntoViewIfNeeded();
		await shot(page, `hub-view-spec-diagram-${size}`);

		if (!proof) {
			expect(await page.evaluate(() => 'specRan' in window)).toBe(false);
			expect(outside).toEqual([]);
			await expect(document.locator('script, form, input, [onerror]')).toHaveCount(0);
			await expect(document.getByRole('img', { name: 'sketch' })).toHaveAttribute('src', pixel);
			await expect(document.getByText('[Image not included: remote]')).toBeVisible();
			await expect(document.locator('a[href^="javascript"]')).toHaveCount(0);
			await expect(document.getByRole('link', { name: 'good' })).toHaveAttribute(
				'rel',
				'noopener noreferrer'
			);
		}

		// Escape in the Other modal returns to the spec, which stays open.
		await answers.getByRole('button', { name: /Other/ }).click();
		const other = page.getByRole('dialog', { name: 'Other answer' });
		await expect(other).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(other).toBeHidden();
		await expect(modal).toBeVisible();

		await answers.getByRole('button', { name: /Ask for changes/ }).click();
		await expect(modal).toBeHidden();
		await expect.poll(() => fixture.sent.length).toBe(1);
		expect(fixture.sent[0]).toMatchObject({ agentId: 'notes', kind: 'answer', option: 3 });
	});
}

for (const size of ['desktop', 'tablet', 'phone'] as const) {
	test(`View design reads the pinned canvas beside the answer choices (${size})`, async ({
		page
	}) => {
		await chatWithSpec(page, size, undefined, false);
		const requests = await mockAskDesign(page);
		await openAskDesign(page);
		expect(requests).toEqual([design.id]);
		await shot(page, `hub-view-design-${size}`);
	});
}

test('the first board column opens a ready design and submits screen votes and a marked-up screenshot', async ({
	page
}) => {
	const { fixture } = await chatWithSpec(page, 'phone', 'design', false);
	await mockAskDesign(page);
	await page
		.getByRole('region', { name: 'Needs you', exact: true })
		.getByRole('button', { name: /Notes service spec/ })
		.click();
	const modal = page.getByRole('dialog', { name: 'Design canvas', exact: true });
	await expect(
		modal.frameLocator('iframe').getByRole('heading', { name: 'Personal desktop' })
	).toBeVisible();
	await modal.getByRole('button', { name: 'Approve this screen' }).click();
	await modal.getByRole('button', { name: 'Next screen' }).click();
	await modal.getByRole('button', { name: 'Request changes to this screen' }).click();
	await expect(modal.getByRole('button', { name: 'Submit screen votes' })).toBeVisible();
	await modal.getByRole('button', { name: 'Request changes', exact: true }).click();
	const feedback = page.getByRole('dialog', { name: 'Request changes', exact: true });
	await feedback
		.getByRole('textbox', { name: 'Comment' })
		.fill('Move the controls above the fold.');
	const screenshot = await page.evaluate(() => {
		const canvas = document.createElement('canvas');
		canvas.width = canvas.height = 32;
		return canvas.toDataURL('image/png').split(',')[1];
	});
	await feedback.getByLabel('Marked-up screenshot (optional)').setInputFiles({
		name: 'review.png',
		mimeType: 'image/png',
		buffer: Buffer.from(screenshot, 'base64')
	});
	await expect(feedback.getByText('Screenshot attached')).toBeVisible();
	await feedback.getByRole('button', { name: 'Send request' }).click();
	await expect
		.poll(() => fixture.sent)
		.toMatchObject([
			{
				itemId: 'item-notes',
				kind: 'answer',
				question: 'Review the design (abcdef123456)?',
				text: 'Request changes\nMove the controls above the fold.\nScreen votes: 1+, 2−',
				reviewScreenshot: expect.stringMatching(/^data:image\/jpeg;base64,/)
			}
		]);
});

test('a ready plan opens its document and approves on the existing Tracker answer path', async ({
	page
}) => {
	const { fixture } = await chatWithSpec(page, 'desktop', 'plan', false);
	await page
		.getByRole('region', { name: 'Needs you', exact: true })
		.getByRole('button', { name: /Notes service spec/ })
		.click();
	const modal = page.getByRole('dialog', { name: 'Plan', exact: true });
	await expect(modal.getByRole('heading', { name: 'Notes service' })).toBeVisible();
	await modal.getByRole('button', { name: 'Approve', exact: true }).click();
	await expect
		.poll(() => fixture.sent)
		.toMatchObject([
			{
				itemId: 'item-notes',
				question: 'Review the plan (abcdef123456)?',
				kind: 'answer',
				option: 1,
				text: 'Approve'
			}
		]);
});

for (const item of ['ct7cts', 'knjaz8'] as const) {
	for (const size of ['desktop', 'tablet', 'phone'] as const) {
		test(`capture the pinned ${item} design in the Hub ask viewer (${size})`, async ({ page }) => {
			const directory = process.env.ASK_DESIGN_PROOF_DIR;
			test.skip(!directory, 'Pinned repository artboards are supplied only for evidence capture.');
			const data = JSON.parse(await readFile(`${directory}/${item}.json`, 'utf8'));
			await chatWithSpec(page, size, 'design', false, data.attachment);
			await mockAskDesign(page, data.canvas);
			await page
				.getByRole('region', { name: 'Needs you', exact: true })
				.getByRole('button', { name: /Notes service spec/ })
				.click();
			const modal = page.getByRole('dialog', { name: data.attachment.title, exact: true });
			const screen = modal.frameLocator('iframe').locator('body');
			await expect(screen).toBeVisible();
			await expect(modal.locator('iframe')).toHaveAttribute('title', data.canvas.boards[0].title);
			await shot(page, `hub-${item}-${size}`);
		});
	}
}

for (const theme of ['dark', 'light'] as const) {
	test(`Home shows the linked map and opens the matching review in ${theme}`, async ({ page }) => {
		await chooseTheme(page, theme);
		const { snapshot } = await hubHomeFixture(page, 'default');
		const { liveOverview, openAsks } = boardAnswer({});
		const ask = openAsks!.find((item) => item.itemId === 'catalogue')!;
		const card = liveOverview.board!.cards.find((item) => item.row.itemId === ask.itemId)!;
		card.row.model = 'gpt-6.3-astra';
		card.map = 'https://github.com/example/garden/issues/1';
		card.mapProgress = {
			done: 3,
			total: 8,
			working: 1,
			blocked: 0,
			checkedAt: liveOverview.readAt,
			error: null,
			failedAt: null
		};
		snapshot.liveOverview = liveOverview;
		snapshot.openAsks = [
			{ ...ask, question: 'Review the design (abcdef123456)?', attachments: [design] }
		];
		await page.goto('/');
		const row = page.locator('[data-task-id="catalogue"]');
		const review = row.getByRole('button', { name: 'Review', exact: true });
		for (const width of [390, 834, 1440]) {
			await page.setViewportSize({ width, height: 940 });
			await expect(row).toContainText('Astra · needs you');
			await expect(row).toContainText('Needs review');
			await expect(row.getByRole('img', { name: '3 of 8 tickets done' })).toBeVisible();
			await expect(review).toBeInViewport();
			await capture(page, `home-review-${theme}-${width}`);
		}
		await review.click();
		await expect(page.getByRole('button', { name: 'Review design' })).toBeVisible();
	});
}
