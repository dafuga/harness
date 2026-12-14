import { expect, test } from '@playwright/test';
import { join } from 'node:path';

// Run from the isolated static fixture directory built by the feedback-preview config.
test.skip(!process.env.FEEDBACK_FIXTURE, 'Requires isolated feedback preview build');
for (const width of [390, 768, 1440]) {
	test('select and repeat at ' + width, async ({ browser }, info) => {
		const phone = width === 390;
		const page = await browser.newPage({
			viewport: { width, height: phone ? 844 : 900 },
			hasTouch: phone
		});
		const errors: string[] = [];
		page.on('pageerror', (error) => errors.push(error.message));
		await page.route('**/*', (route) => {
			const url = new URL(route.request().url());
			if (
				url.origin !== 'https://example.test' ||
				(url.pathname !== '/' && !/^\/assets\/[\w.-]+$/.test(url.pathname))
			) {
				errors.push('Unexpected request');
				return route.abort();
			}
			return route.fulfill({
				path: join(process.cwd(), url.pathname === '/' ? 'index.html' : url.pathname)
			});
		});
		const trigger = page.locator('.corner-actions .fb-trigger');
		const dialog = page.getByRole('dialog');
		const send = page.locator('.fb-send');
		const example = page.locator('#example');
		async function shot(name: string) {
			await page.evaluate(async () => {
				await document.fonts.ready;
				await Promise.all([...document.images].map((image) => image.decode()));
				await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
			});
			await page.screenshot({ path: info.outputPath(name + '.png') });
		}
		await page.goto('https://example.test/');
		await expect(trigger).toBeVisible();
		await expect(page.locator('.fb-trigger')).toHaveCount(1);
		const box = (await trigger.boundingBox())!;
		const chief = (await page.locator('#chief-btn').boundingBox())!;
		const content = (await page.locator('main').boundingBox())!;
		expect(chief.x + chief.width).toBeLessThan(box.x);
		expect(content.y + content.height).toBeLessThanOrEqual(Math.min(chief.y, box.y));
		expect(width - box.x - box.width).toBeLessThanOrEqual(20);
		if (phone)
			expect(Math.max(box.y + box.height, chief.y + chief.height)).toBeLessThan((await page.locator('.tabbar').boundingBox())!.y);
		await shot('dock');
		const item = (await example.boundingBox())!;
		const x = item.x + 25,
			y = item.y + 20;
		if (phone) {
			await trigger.tap();
			await page.touchscreen.tap(x, y);
		} else {
			await trigger.click();
			await page.mouse.move(x, y);
			await expect(page.locator('.fb-outline')).toBeVisible();
			await page.mouse.click(x, y);
		}
		await expect(dialog).toBeVisible();
		await expect(dialog.locator('img')).toBeVisible();
		await page.getByLabel('Note').fill('Make this label more specific.');
		await shot('note');
		await send.click();
		await expect(page.getByRole('status')).toContainText('Sent');
		if (phone) {
			const cdp = await page.context().newCDPSession(page);
			for (const type of ['touchStart', 'touchMove', 'touchEnd'] as const)
				await cdp.send('Input.dispatchTouchEvent', {
					type,
					touchPoints:
						type === 'touchEnd'
							? []
							: [{ x: type === 'touchStart' ? x : x + 120, y: type === 'touchStart' ? y : y + 60 }]
				});
		} else {
			await page.mouse.move(x, y);
			await page.mouse.down();
			await page.mouse.move(x + 120, y + 60);
			await page.mouse.up();
		}
		await expect(dialog.locator('img')).toBeVisible();
		expect(
			await dialog.locator('img').evaluate((image) => (image as HTMLImageElement).naturalWidth)
		).toBe(120);
		await page.keyboard.press('Escape');
		await expect(trigger).toBeFocused();
		await page.goto('https://example.test/?fail');
		await trigger.press('Enter');
		await page.keyboard.press('ArrowDown');
		await page.keyboard.press('Enter');
		await page.getByLabel('Note').fill('Keep my draft');
		await send.click();
		await expect(page.getByRole('status')).toContainText('unconfirmed');
		await expect(page.getByLabel('Note')).toHaveValue('Keep my draft');
		await page.getByText('Cancel').click();
		await expect(trigger).toBeVisible();
		expect(errors).toEqual([]);
		await page.close();
	});
}
