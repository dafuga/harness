// @harness-uid u_iu7g5irp4z
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { comparePixels } from './shared-checks/checkUnitPixels';
import type { hubPlan } from './DesignFactory.hub';
export async function testHub(out: string, plan: ReturnType<typeof hubPlan>) {
	const { chromium } = await import('playwright-core');
	const browser = await chromium.launch();
	const pictures = [];
	try {
		for (const [i, device] of plan.checks.viewports.entries()) {
			const reference = readFileSync(plan.references[i]!.file);
			const { width, height } = PNG.sync.read(reference);
			const page = await browser.newPage({
				offline: true,
				viewport: { width, height },
				reducedMotion: 'reduce'
			});
			const errors: string[] = [];
			page.on('pageerror', (err) => errors.push(err.message));
			page.on('request', (req) => {
				if (/^https?:/.test(req.url())) errors.push('External request');
			});
			page.setDefaultTimeout(4000);
			const url = pathToFileURL(out + '/built.html').href;
			try {
				const response = await page.goto(url);
				assert(
					response &&
						(await response.text())
							.split('<script type="application/json"')[0]
							?.includes('data-binding="0-0"'),
					'Missing SSR content'
				);
				await page.waitForSelector('body[data-ready]');
				await page.evaluate(() => document.fonts.ready);
				const rows = page.locator('[data-binding]:visible');
				const desktopBoard = width > 960 && plan.checks.filters.length > 0;
				assert.equal(
					await rows.count(),
					desktopBoard ? plan.checks.filters.reduce((n, g) => n + g.count, 0) : plan.checks.items
				);
				assert.equal(
					await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
					true,
					'Page overflow'
				);
				const file = out + '/' + device + '.png';
				const actual = await page.screenshot({ path: file, animations: 'disabled' });
				const result = comparePixels(reference, actual);
				pictures.push({
					device,
					file,
					match: Number(result.match.toFixed(2)),
					status: 'unreviewed'
				});
				const first = page.locator('[data-binding="' + plan.checks.open + '"]');
				await first.getByRole('button').first().click();
				const dialog = page.getByRole('dialog');
				await dialog.waitFor();
				assert((await dialog.innerText()).includes(plan.checks.expected));
				await page.keyboard.press('Escape');
				await dialog.waitFor({ state: 'hidden' });
				if (plan.checks.toggle) {
					const toggle = page
						.locator('[data-binding="' + plan.checks.toggle + '"]')
						.getByRole('switch');
					const before = await toggle.isChecked();
					await toggle.click();
					assert.equal(await toggle.isChecked(), !before, 'Switch did not update');
					await toggle.click();
					assert.equal(await toggle.isChecked(), before);
				}
				for (const group of plan.checks.filters) {
					if (desktopBoard) {
						await page.getByRole('heading', { name: group.title, exact: true }).waitFor();
						continue;
					}
					await page.getByRole('button', { name: group.title, exact: true }).click();
					assert.equal(await rows.count(), group.count);
				}
				if (plan.checks.filters.length) {
					await page.getByRole('searchbox', { name: 'Find a task' }).fill('No matching entry 5829');
					assert.equal(await rows.count(), 0);
				}
				assert.deepEqual(errors, []);
			} catch (error) {
				if (errors.length) throw Error(errors.join(' | '));
				throw error;
			}
			await page.close();
		}
	} finally {
		await browser.close();
	}
	const result = { page: plan.page, pictures };
	writeFileSync(out + '/results.json', JSON.stringify(result, null, 2));
	return result;
}
