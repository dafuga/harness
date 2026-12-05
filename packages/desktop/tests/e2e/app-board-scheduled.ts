import { expect, type Page, type TestInfo } from '@playwright/test';
import { captureBoardState, sent, sizes } from './app-board-fixture';

export async function expectScheduledChat(page: Page, info: TestInfo) {
	const dialog = page.getByRole('dialog', { name: 'Scheduled', exact: true });
	const title = 'Nightly browser tests';
	const row = dialog.getByRole('button', { name: title, exact: true });
	const chat = page.getByRole('dialog', { name: 'Chief of Staff', exact: true });
	await page
		.getByRole('navigation', { name: 'Pages' })
		.getByRole('button', { name: 'Scheduled' })
		.click();
	for (const [width, height] of [
		[1440, 900],
		[920, 900],
		[390, 844]
	]) {
		await page.setViewportSize({ width, height });
		await page.getByRole('button', { name: 'Open scheduled', exact: true }).click();
		await row.click();
		await captureBoardState(page, info, `scheduled-chat-${width}`);
		await expect(chat.getByLabel('Attached item')).toHaveText(`About ${title}`);
		const message = `Can we move the ${width} review?`;
		await chat.getByRole('textbox', { name: 'Message Chief of Staff' }).fill(message);
		await chat.getByRole('button', { name: 'Send', exact: true }).click();
		await expect
			.poll(async () => await sent(page))
			.toContainEqual({
				method: 'homeChat',
				input: expect.objectContaining({
					agentId: 'cos',
					itemId: 'cos',
					kind: 'message',
					text: expect.stringContaining(`${message}\n\nAttached Hub item: ${title} (scheduled-0)`)
				})
			});
		await expect(chat.getByText(/Stored in Tracker/)).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(chat).toBeHidden();
		await expect(row).toBeFocused();
		await page.keyboard.press('Escape');
		await expect(dialog).toBeHidden();
	}
	await page.setViewportSize(sizes.mac);
}
