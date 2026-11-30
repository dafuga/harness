import { expect, test } from '../../../../test/support/browserTest';
import { column } from './hub-home-click-through';
import {
	agentsRegion,
	dock,
	expectScope,
	part,
	personalProject,
	reminders,
	scopeHome,
	scopeSwitch,
	shot,
	tags
} from './hub-home-scope-fixture';

/**
 * The Work, Personal or Both switch on Home. TAKE_SCREENSHOT=1 keeps the pictures in
 * output/ct7cts-scope.
 */
test.setTimeout(60000);

for (const scheme of ['dark', 'light'] as const) {
	test(`Work, Personal and Both change the cards, counts, agents and reminders (desktop, ${scheme})`, async ({
		page
	}) => {
		const hub = await scopeHome(page, 'desktop', scheme);
		await expectScope(page, 'both');
		const alert = await dock(page).getAttribute('aria-label');
		expect(alert).toBe('Agents, 2 have questions');
		// In Both every task, agent and reminder says which kind it is, with a word.
		const cards = page.locator('.hb-card');
		await expect(cards.locator('.hs-tag')).toHaveCount(12);
		await expect(cards.filter({ hasText: personalProject }).locator('.hs-tag')).toHaveText([
			'Personal',
			'Personal',
			'Personal'
		]);
		await expect(agentsRegion(page).locator('.hs-tag')).toHaveText(['Work', 'Work', 'Personal']);
		await expect(reminders(page).locator('.hs-tag')).toHaveText(['Work', 'Personal']);
		await expect(page.locator('.hb-stat-needs')).toContainText('1 work · 1 personal');
		await shot(page, `both-desktop-${scheme}`);

		await part(page, 'Work').click();
		await expectScope(page, 'work');
		await expect(tags(page)).toHaveCount(0);
		await expect(page.locator('.hb-card').filter({ hasText: personalProject })).toHaveCount(0);
		await expect(page.getByRole('group', { name: 'Filter by project' })).not.toContainText(
			personalProject
		);
		await expect(column(page, 'Done')).toContainText('No work tasks');
		await expect(reminders(page).getByRole('heading', { name: 'Personal' })).toHaveCount(0);
		await expect(dock(page)).toHaveAttribute('aria-label', alert!);
		await shot(page, `work-desktop-${scheme}`);

		await part(page, 'Personal').click();
		await expectScope(page, 'personal');
		await expect(tags(page)).toHaveCount(0);
		await expect(page.locator('.hb-card').filter({ hasText: 'garden-app' })).toHaveCount(0);
		await expect(page.getByRole('group', { name: 'Filter by project' })).not.toContainText(
			'garden-app'
		);
		await expect(column(page, 'To do')).toContainText('No personal tasks');
		await expect(agentsRegion(page).locator('.hh-agent-card')).toContainText([personalProject]);
		await expect(reminders(page)).toContainText('Water the sample plant');
		await expect(dock(page)).toHaveAttribute('aria-label', alert!);
		await shot(page, `personal-desktop-${scheme}`);

		await part(page, 'Both').click();
		await expectScope(page, 'both');
		expect(hub.saved).toEqual([{ scope: 'work' }, { scope: 'personal' }, { scope: 'both' }]);
	});

	test(`the switch is the first row on an iPhone and nothing runs off the side (${scheme})`, async ({
		page
	}) => {
		await scopeHome(page, 'phone', scheme);
		await expectScope(page, 'both', true);
		const group = (await scopeSwitch(page).boundingBox())!;
		const strip = (await page.locator('.hb-strip').boundingBox())!;
		// A full row with the page's gutter on both sides, above the numbers.
		expect(group.x).toBeGreaterThanOrEqual(16);
		expect(group.x + group.width).toBeLessThanOrEqual(390 - 16);
		expect(group.width).toBeGreaterThanOrEqual(390 - 2 * 16 - 1);
		expect(strip.y).toBeGreaterThanOrEqual(group.y + group.height + 12);
		for (const name of ['Work', 'Personal', 'Both'] as const) {
			const box = (await part(page, name).boundingBox())!;
			expect(box.height).toBeGreaterThanOrEqual(44);
			expect(await part(page, name).evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(
				true
			);
		}
		const fits = () =>
			page.evaluate(() => {
				const root = document.documentElement;
				return root.scrollWidth <= root.clientWidth;
			});
		expect(await fits()).toBe(true);
		await shot(page, `both-phone-${scheme}`);
		for (const [name, scope] of [
			['Work', 'work'],
			['Personal', 'personal']
		] as const) {
			await part(page, name).click();
			await expectScope(page, scope, true);
			await expect(tags(page)).toHaveCount(0);
			expect(await fits()).toBe(true);
			await shot(page, `${scope}-phone-${scheme}`);
		}
		// The narrowest phone still fits the three parts.
		await page.setViewportSize({ width: 320, height: 700 });
		expect(await fits()).toBe(true);
		for (const name of ['Work', 'Personal', 'Both'] as const)
			expect(await part(page, name).evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(
				true
			);
	});
}

test('the choice is kept by the Hub, survives a reload and paints before the Hub answers', async ({
	page,
	baseURL,
	browserErrors
}) => {
	const hub = await scopeHome(page, 'desktop');
	await part(page, 'Personal').click();
	await expectScope(page, 'personal');
	expect(hub.saved).toEqual([{ scope: 'personal' }]);
	await page.reload();
	await expectScope(page, 'personal');
	expect(await page.evaluate(() => localStorage.getItem('harness.homeScope'))).toBe('personal');

	// Another device chose Work: this one follows on its next read.
	hub.scope = 'work';
	await page.reload();
	await expectScope(page, 'work');
	expect(hub.saved).toEqual([{ scope: 'personal' }]);

	// A save the Hub refuses still holds here, and is sent again when the Hub answers.
	hub.refuse = true;
	await part(page, 'Both').click();
	await expectScope(page, 'both');
	await page.reload();
	await expectScope(page, 'both');
	hub.refuse = false;
	await page.reload();
	await expectScope(page, 'both');
	await expect.poll(() => hub.saved).toEqual([{ scope: 'personal' }, { scope: 'both' }]);
	expect(hub.refused).toBeGreaterThan(0);
	for (let index = 0; index < hub.refused; index++)
		browserErrors.expectError({
			type: 'console',
			message:
				'Failed to load resource: the server responded with a status of 503 (Service Unavailable)',
			source: new URL('/api/hub-home/scope', baseURL).href,
			reason: 'The Hub refuses this save on purpose, to show the choice still holds.'
		});
});

test('the keyboard reaches the switch and changes it', async ({ page }) => {
	const hub = await scopeHome(page, 'desktop');
	await part(page, 'Both').focus();
	await page.keyboard.press('Shift+Tab');
	await expect(part(page, 'Personal')).toBeFocused();
	await page.keyboard.press('Shift+Tab');
	await expect(part(page, 'Work')).toBeFocused();
	// A ring shows where the keyboard is.
	const ring = await part(page, 'Work').evaluate((node) => {
		const style = getComputedStyle(node);
		return style.outlineStyle !== 'none' && Number.parseFloat(style.outlineWidth) >= 2;
	});
	expect(ring).toBe(true);
	await page.keyboard.press('Enter');
	await expectScope(page, 'work');
	await page.keyboard.press('Tab');
	await expect(part(page, 'Personal')).toBeFocused();
	await page.keyboard.press('Space');
	await expectScope(page, 'personal');
	await page.keyboard.press('ArrowRight');
	await expect(part(page, 'Both')).toBeFocused();
	await expectScope(page, 'both');
	await page.keyboard.press('ArrowLeft');
	await page.keyboard.press('ArrowLeft');
	await expect(part(page, 'Work')).toBeFocused();
	await expectScope(page, 'work');
	expect(hub.saved.at(-1)).toEqual({ scope: 'work' });
});
