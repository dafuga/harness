import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from '../../../../test/support/browserTest';
import { buildShellFixture, openShellPage, removeShellFixture } from './support/shellFixture';

/**
 * The Prototype page opened from the real Projects page: every Hub page in
 * the switcher shows that page's live Hub body (the same components the
 * workspace renders, host overrides included) inside the platform frame.
 * No page may fall back to the honest empty state, and none may overflow.
 */
let home = '';

test.beforeAll(() => {
	test.setTimeout(240_000);
	home = buildShellFixture(['prototype']);
});
test.afterAll(() => removeShellFixture(home));

const pages = [
	['home', 'Home', 'Needs you'],
	['tasks', 'Tasks', 'Reply to Camille about the January visit'],
	['projects', 'Projects', 'Home prototype part'],
	['agents', 'Agents', 'Dad'],
	['computers', 'Computers', 'daniel-primary-mbp'],
	['reminders', 'Schedules', 'Renew parking permit'],
	['plans', 'Plans', 'Ship the prototype viewer'],
	['vault', 'Vault', 'requests waiting for review'],
	['settings', 'Settings', 'Split work and personal']
] as const;

for (const [name, width, height] of [
	['desktop', 1440, 900],
	['phone', 390, 844]
] as const) {
	test(`the prototype page shows a live render for every Hub page at ${name} size`, async ({
		browser,
		browserErrors
	}) => {
		const context = await browser.newContext({ viewport: { width, height } });
		browserErrors.watch(context);
		const page = await context.newPage();
		await openShellPage(page, home, 'prototype');

		await page.locator('.pc-open').first().click();
		await page.getByRole('button', { name: 'Open prototype' }).click();

		const dialog = page.locator('dialog.prototype');
		await expect(dialog).toBeVisible();
		await expect(dialog).toHaveAttribute('aria-label', 'Home');
		await expect(page.getByText('Every Hub page from one set of parts')).toBeVisible();

		const switcher = dialog.getByRole('combobox', { name: 'Hub page' });
		await expect(switcher).toBeVisible();
		const options = await switcher.locator('option').allTextContents();
		expect(options).toEqual(pages.map(([, label]) => label));

		const folder = join('output/prototype-live');
		await mkdir(folder, { recursive: true });

		for (const [id, label, marker] of pages) {
			await switcher.selectOption(id);
			await expect(dialog, label).toHaveAttribute('aria-label', label);
			const body = dialog.locator('.layout');
			await expect(body).toContainText(marker);
			const text = (await body.innerText()).trim();
			expect(text.length, `${label} live body`).toBeGreaterThan(20);
			expect(text, `${label} live body`).not.toContain('No live render for');

			const overflow = await page.evaluate(() => {
				const layout = document.querySelector('dialog.prototype .layout');
				return {
					scrollWidth: document.documentElement.scrollWidth,
					clientWidth: document.documentElement.clientWidth,
					layoutScrollWidth: layout?.scrollWidth ?? 0,
					layoutClientWidth: layout?.clientWidth ?? 0
				};
			});
			expect(overflow.scrollWidth, `${label} page overflow`).toBeLessThanOrEqual(
				overflow.clientWidth
			);
			expect(overflow.layoutScrollWidth, `${label} layout overflow`).toBeLessThanOrEqual(
				overflow.layoutClientWidth
			);

			await page.screenshot({
				path: join(folder, `${name}-${id}.png`),
				animations: 'disabled'
			});
		}

		await context.close();
	});
}
