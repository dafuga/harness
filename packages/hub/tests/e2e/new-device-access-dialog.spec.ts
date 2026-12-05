import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test, type Page } from '../../../../test/support/browserTest';
import {
	blockOutboundRoutes,
	deviceAccessExample,
	mountDeviceAccessExample
} from './new-device-access-dialog-browser';
import { hubHomeFixture } from './hub-home-fixture';
import { chooseTheme } from '../../../../test/support/chooseTheme';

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

/** Both actions stay whole inside the card, and line up with the card's side padding. */
async function expectActionsInside(page: Page, padding: number) {
	const dialog = page.getByRole('dialog');
	const card = (await dialog.boundingBox())!;
	for (const button of await dialog.getByRole('button').all()) {
		await expect(button).toBeInViewport({ ratio: 1 });
		const box = (await button.boundingBox())!;
		expect(box.y + box.height).toBeLessThanOrEqual(card.y + card.height - 12);
		const visible = await button.evaluate((element) => {
			const { x, y, width, height } = element.getBoundingClientRect();
			return element.contains(document.elementFromPoint(x + width / 2, y + height - 2));
		});
		expect(visible, 'the bottom of the button is not clipped').toBe(true);
	}
	const approve = (await dialog.getByRole('button', { name: /^Confirm with/ }).boundingBox())!;
	expect(Math.abs(card.x + card.width - (approve.x + approve.width) - padding)).toBeLessThan(3);
}

for (const { name, width, height, method } of views) {
	test(`device access approval in the ${name} layout`, async ({ page, baseURL }, info) => {
		await page.setViewportSize({ width, height });
		await blockOutboundRoutes(page, baseURL!);
		await chooseTheme(page, 'light');
		await hubHomeFixture(page, 'default');
		await Promise.all([
			page.waitForResponse((response) => new URL(response.url()).pathname === '/api/hub-home'),
			page.goto('/')
		]);
		await page
			.getByRole('heading', { name: 'Home', exact: true, includeHidden: true })
			.waitFor({ state: 'attached' });
		await mountDeviceAccessExample(page, example);
		const controls = page.locator('[data-device-access-controls]');
		const open = controls.getByRole('button', { name: 'Review new device' });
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
		await expect(page).toHaveTitle('Harness · Home');
		await expect(
			page.getByRole('heading', { name: 'Home', exact: true, includeHidden: true })
		).toBeVisible();
		if (name === 'desktop') {
			await expect(
				page.locator('.hs-sidebar').getByRole('button', { name: 'Home', includeHidden: true })
			).toHaveAttribute('aria-current', 'page');
		} else {
			const denyBox = (await deny.boundingBox())!;
			expect(height - denyBox.y - denyBox.height, 'phone footer bottom inset').toBe(24);
		}

		await field.fill('876543');
		await field.press('Enter');
		await expect(dialog.getByRole('alert')).toHaveText('The code did not match. Try again.');
		await screenshot(page, directory, `device-access-${name}-error`);
		await expectActionsInside(page, name === 'phone' ? 16 : 24);
		await field.fill('000123');
		await approve.click();
		await expect(field).toBeDisabled();
		await expect(deny).toBeDisabled();
		await expect(approve).toBeDisabled();
		await page.evaluate(() => window.postMessage('confirm-device-fixture', '*'));
		await expect(dialog).toHaveCount(0);
		await expect(open).toBeFocused();
		await expect(controls.getByRole('status')).toHaveText('Simulated approval');

		await open.click();
		await expect(field).toHaveValue('');
		await field.fill('876543');
		await page.keyboard.press('Escape');
		await expect(dialog).toHaveCount(0);
		await expect(controls.getByRole('status')).toHaveText('Dismissed');
		await open.click();
		await expect(field).toHaveValue('');
		await deny.click();
		await expect(dialog).toHaveCount(0);
		await expect(controls.getByRole('status')).toHaveText('Simulated denial');
	});
}
