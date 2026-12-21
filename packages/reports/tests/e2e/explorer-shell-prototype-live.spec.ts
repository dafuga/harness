import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from '../../../../test/support/browserTest';
import { buildShellFixture, openShellPage, removeShellFixture } from './support/shellFixture';

/**
 * The Prototype page alone: today's live Home body under a Home title, a
 * switcher listing every Hub page, and an honest empty state for a page
 * with no live render in this review. The saved 18 Dec image must not win
 * over the live body.
 */
let home = '';

test.beforeAll(() => {
	test.setTimeout(240_000);
	home = buildShellFixture(['prototype']);
});
test.afterAll(() => removeShellFixture(home));

for (const [name, width, height] of [
	['desktop', 1440, 900],
	['phone', 390, 844]
] as const) {
	test(`the prototype page shows live Home with a page switcher at ${name} size`, async ({
		browser,
		browserErrors
	}) => {
		const context = await browser.newContext({ viewport: { width, height } });
		browserErrors.watch(context);
		const page = await context.newPage();
		await openShellPage(page, home, 'prototype');

		await expect(page.getByRole('heading', { name: 'Home', exact: true })).toBeVisible();
		await expect(page.getByText('Every Hub page from one set of parts')).toBeVisible();
		await expect(page.getByTestId('live-home')).toBeVisible();
		await expect(page.getByText('Today live Home body')).toBeVisible();

		const switcher = page.getByRole('combobox', { name: 'Hub page' });
		await expect(switcher).toBeVisible();
		const options = await switcher.locator('option').allTextContents();
		expect(options).toEqual([
			'Home',
			'Tasks',
			'Projects',
			'Agents',
			'Computers',
			'Schedules',
			'Plans',
			'Vault',
			'Settings'
		]);

		await switcher.selectOption('tasks');
		await expect(page.getByRole('heading', { name: 'Tasks', exact: true })).toBeVisible();
		await expect(page.getByText('No live render for Tasks yet.')).toBeVisible();
		await expect(page.getByTestId('live-home')).toHaveCount(0);

		await switcher.selectOption('home');
		await expect(page.getByTestId('live-home')).toBeVisible();

		const overflow = await page.evaluate(() => ({
			scrollWidth: document.documentElement.scrollWidth,
			clientWidth: document.documentElement.clientWidth
		}));
		expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth);

		const folder = join('output/prototype-live');
		await mkdir(folder, { recursive: true });
		await page.screenshot({ path: join(folder, `${name}.png`), animations: 'disabled' });
		await context.close();
	});
}
