import { expect, test } from '../../../../test/support/browserTest';
import { appBoard, sent } from './app-board-fixture';
import { sampleClock, sampleHome } from './app-board-sample';

for (const surface of ['mac', 'phone'] as const) {
	test(`Chief of Staff mirrors an approved computer's chat in the ${surface} renderer`, async ({
		page
	}) => {
		const home = sampleHome();
		home.cosTranscript = {
			connected: true,
			entries: [
				{
					id: '00000000-0000-4000-8000-000000000001',
					kind: 'assistant',
					at: new Date(sampleClock).toISOString(),
					text: 'Ready to help.'
				}
			]
		};
		await appBoard(page, surface, { home });
		await expect(page.locator('[data-mock-badge]')).toHaveText('MOCK DATA');
		await page.getByRole('button', { name: /^Agents,/ }).click();
		await page
			.getByRole('dialog', { name: 'Agents' })
			.getByRole('button', { name: /Chief of Staff/ })
			.first()
			.click();
		const chat = page.getByRole('dialog', { name: 'Chat with Chief of Staff' });
		await expect(chat.getByText('Live session')).toBeVisible();
		await expect(chat.getByText('Ready to help.')).toBeVisible();
		await chat.getByRole('textbox', { name: 'Message Chief of Staff' }).fill('Can you see this?');
		await chat.getByRole('button', { name: 'Send', exact: true }).click();
		await expect.poll(async () => (await sent(page)).length).toBe(1);
		await expect(chat.getByRole('listitem').filter({ hasText: 'Can you see this?' })).toContainText(
			'Delivered'
		);
		await expect(chat.getByRole('listitem').filter({ hasText: 'Can you see this?' })).toHaveCount(
			1
		);
		await expect(chat.getByText('I received your message.', { exact: false })).toBeVisible();
	});
}
