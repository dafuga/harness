import { expect, test } from '../../../../test/support/browserTest';
import { appBoard, emulatePhoneSafeArea, tasks } from './app-board-fixture';
import {
	auditIphoneProMaxSafeArea,
	phoneProMax,
	sampleHomeWithLongSession
} from './app-board-iphone-safe-area';

test.setTimeout(60000);
test.use({ timezoneId: 'Europe/Lisbon' });

for (const scheme of ['dark', 'light'] as const) {
	test(`iPhone 16 Pro Max headers, sheets, and long chat subtitles clear safe areas (${scheme})`, async ({
		page
	}, info) => {
		await appBoard(page, 'phone', {
			scheme,
			viewport: phoneProMax,
			home: sampleHomeWithLongSession()
		});
		await emulatePhoneSafeArea(page);
		await auditIphoneProMaxSafeArea(page, info);
	});
}

test('a paired iPhone can reopen Hub Tasks and still use the local board', async ({
	page
}, info) => {
	const destination = process.env.VITE_HARNESS_TASKS_URL;
	await appBoard(page, 'phone', { viewport: phoneProMax });
	await emulatePhoneSafeArea(page);
	await expect(page.locator('[data-mock-badge]')).toHaveText('MOCK DATA');
	await expect(tasks(page, 'phone')).toBeVisible();
	const entry = page.getByRole('link', { name: 'Open Hub Tasks' });
	if (destination) {
		await expect(entry).toHaveAttribute('href', destination);
		await entry.click({ trial: true });
		await page.evaluate(async () => {
			await document.fonts.ready;
			await Promise.all(Array.from(document.images, (image) => image.decode()));
		});
		await page.screenshot({ path: info.outputPath('hub-entry.png') });
	} else await expect(entry).toHaveCount(0);
	await tasks(page, 'phone').click();
	await expect(page.locator('.hb-card[data-needs]')).toHaveCount(3);
});
