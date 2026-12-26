import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from '../../../../test/support/browserTest';
import { buildShellFixture, openShellPage, removeShellFixture } from './support/shellFixture';

/**
 * The real HubPersonalWorkspace -> ProjectsPage -> PrototypePage path:
 * open a published HomePage prototype and switch across all 9 Hub pages.
 * Every page must render its live Hub component inside PreviewPlatformFrame
 * with non-empty body and zero horizontal overflow at desktop and phone sizes.
 */
let home = '';

const expectedPages = [
	['home', 'Home', '[data-home-tile="tasks"]'],
	['tasks', 'Tasks', '[data-harness-component="personal-board-view"]'],
	['projects', 'Projects', '[data-harness-component="projects-page"]'],
	['agents', 'Agents', '[data-harness-component="personal-agents-view"]'],
	['computers', 'Computers', '[data-part="ComputersPage"]'],
	['reminders', 'Schedules', '[data-harness-component="calendar-page"]'],
	['plans', 'Plans', '[data-harness-component="plans-page"]'],
	['vault', 'Vault', '[data-harness-component="vault-page"]'],
	['settings', 'Settings', '[data-harness-component="settings-page"]']
] as const;

test.beforeAll(() => {
	test.setTimeout(240_000);
	home = buildShellFixture(['prototype']);
});
test.afterAll(() => removeShellFixture(home));

for (const [name, width, height] of [
	['desktop', 1440, 900],
	['phone', 390, 844]
] as const) {
	test(`the prototype page renders live content for all 9 Hub pages at ${name} size`, async ({
		browser,
		browserErrors
	}) => {
		const context = await browser.newContext({ viewport: { width, height } });
		browserErrors.watch(context);
		const page = await context.newPage();
		await openShellPage(page, home, 'prototype');

		await page
			.locator('[data-harness-component="projects-page"]')
			.getByRole('button', { name: /Home/ })
			.first()
			.click();
		await page.getByRole('button', { name: 'Open prototype' }).click();

		const dialog = page.getByRole('dialog');
		await expect(dialog).toBeVisible();
		await expect(dialog.getByText('Every Hub page from one set of parts')).toBeVisible();

		const pageButton = dialog.getByRole('button', { name: /^Page: .*Show all pages$/ });
		await expect(pageButton).toBeVisible();
		await pageButton.click();
		const menu = dialog.getByRole('menu', { name: 'Hub page' });
		await expect(menu).toBeVisible();
		const options = await menu.getByRole('menuitemradio').allTextContents();
		expect(options).toEqual(expectedPages.map(([, label]) => label));
		await pageButton.click();

		const folder = join('output/prototype-live');
		await mkdir(folder, { recursive: true });

		for (const [id, label, selector] of expectedPages) {
			await pageButton.click();
			await dialog.getByRole('menuitemradio', { name: label, exact: true }).click();
			await expect(dialog.getByRole('heading', { name: label, exact: true }).first()).toBeVisible();
			await expect(dialog.getByText(`No live render for ${label} yet.`)).toHaveCount(0);

			const bodyEl = dialog.locator('[data-part="PrototypePage"] .layout > *').first();
			await expect(bodyEl).toBeVisible();
			await expect(bodyEl.locator(selector)).toBeVisible();
			const text = (await bodyEl.innerText()).trim();
			expect(text.length, `${name} ${id} body should be non-empty`).toBeGreaterThan(0);

			const overflow = await page.evaluate(() => ({
				scrollWidth: document.documentElement.scrollWidth,
				clientWidth: document.documentElement.clientWidth
			}));
			expect(overflow.scrollWidth, `${name} ${id} overflow`).toBeLessThanOrEqual(
				overflow.clientWidth
			);

			const headerOverlap = await dialog.evaluate((el) => {
				const head = el.querySelector('[data-part="PreviewTopBar"]');
				if (!head) return false;
				const back = head.querySelector('.pvb-ib')?.getBoundingClientRect();
				const titles = head.querySelector('.pvb-pg-wrap')?.getBoundingClientRect();
				const actions = head.querySelector('.pvb-actions')?.getBoundingClientRect();
				const overlaps = (a?: DOMRect, b?: DOMRect) =>
					!!a &&
					!!b &&
					a.width > 0 &&
					b.width > 0 &&
					a.left < b.right - 1 &&
					a.right > b.left + 1 &&
					a.top < b.bottom - 1 &&
					a.bottom > b.top + 1;
				return overlaps(back, titles) || overlaps(back, actions) || overlaps(titles, actions);
			});
			expect(headerOverlap, `${name} ${id} header overlap`).toBe(false);

			await page.screenshot({
				path: join(folder, `${name}-${id}.png`),
				animations: 'disabled'
			});
		}

		await context.close();
	});
}
