import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test, type Page } from '../../../../test/support/browserTest';
import { deviceAccessExample, loadDeviceAccessExample } from './new-device-access-dialog-browser';

let example: Awaited<ReturnType<typeof deviceAccessExample>>;
test.beforeAll(async () => {
	example = await deviceAccessExample();
});

const views = [
	{ name: 'desktop', width: 1440, height: 960, method: 'Touch ID' },
	{ name: 'phone', width: 390, height: 780, method: 'Face ID' }
];

async function screenshot(page: Page, directory: string, name: string) {
	await mkdir(directory, { recursive: true });
	await page.evaluate(async () => {
		await document.fonts.ready;
		for (const image of document.images) {
			if (!image.getClientRects().length) continue;
			await image.decode();
			if (!image.naturalWidth || !image.naturalHeight) throw new Error('Image did not render.');
		}
	});
	await page.screenshot({ path: join(directory, `${name}.png`), animations: 'disabled' });
}

for (const { name, width, height, method } of views) {
	test(`device access approval in the ${name} layout`, async ({ page }, info) => {
		await page.setViewportSize({ width, height });
		await loadDeviceAccessExample(page, example);
		const open = page.getByRole('button', { name: 'Review new device' });
		const dialog = page.getByRole('dialog', { name: 'Give this new device access?' });
		const field = dialog.getByRole('textbox', { name: 'Type the code shown on the new device' });
		const approve = dialog.getByRole('button', { name: `Confirm with ${method}` });
		const deny = dialog.getByRole('button', { name: 'Deny', exact: true });
		const directory = process.env.HEADLESS_RUN_ARTIFACTS ?? info.outputDir;
		const started = performance.now();
		await open.click();
		await expect(dialog).toBeVisible();
		const openMs = performance.now() - started;
		const { usedSize: jsHeapBytes } = await (
			await page.context().newCDPSession(page)
		).send('Runtime.getHeapUsage');
		await info.attach('modal-renderer-observations.json', {
			body: JSON.stringify({ viewport: name, openMs, jsHeapBytes }),
			contentType: 'application/json'
		});
		await expect(dialog.getByText('Personal account', { exact: true })).toBeVisible();
		await expect(dialog.getByText('23:58 from Lisbon, PT', { exact: true })).toBeVisible();
		await expect(field).toHaveAttribute('inputmode', 'numeric');
		await expect(approve).toBeDisabled();
		await screenshot(page, directory, `device-access-${name}`);

		await field.fill('876543');
		await field.press('Enter');
		await expect(dialog.getByRole('alert')).toHaveText('The code did not match. Try again.');
		await screenshot(page, directory, `device-access-${name}-error`);
		await field.fill('000123');
		await approve.click();
		await expect(field).toBeDisabled();
		await expect(deny).toBeDisabled();
		await expect(approve).toBeDisabled();
		await page.evaluate(() => window.postMessage('confirm-device-fixture', '*'));
		await expect(dialog).toHaveCount(0);
		await expect(open).toBeFocused();
		await expect(page.getByRole('status')).toHaveText('Simulated approval');

		await open.click();
		await expect(field).toHaveValue('');
		await field.fill('876543');
		await page.keyboard.press('Escape');
		await expect(dialog).toHaveCount(0);
		await expect(page.getByRole('status')).toHaveText('Dismissed');
		await open.click();
		await expect(field).toHaveValue('');
		await deny.click();
		await expect(dialog).toHaveCount(0);
		await expect(page.getByRole('status')).toHaveText('Simulated denial');
	});
}
