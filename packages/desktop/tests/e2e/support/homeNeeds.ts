import { expect, type Page } from '../../../../../test/support/browserTest';

/** Reads the Needs you summary count on Home, then opens Duet Tasks to inspect waiting items. */
export async function openHomeNeeds(page: Page) {
	const summary = page.getByRole('list', { name: 'Summary', exact: true });
	const needs = summary.getByRole('listitem').filter({ hasText: /^Needs you\b/ });
	await expect(needs).toBeVisible();
	const countText = ((await needs.textContent()) ?? '').replace(/\D+/g, '');
	await page.getByRole('button', { name: /^Tasks(?: \d+)?$/ }).click();
	const list = page.getByRole('region', { name: 'Tasks list', exact: true });
	await expect(list).toBeVisible();
	return {
		countText,
		list,
		waiting: list.locator('article').filter({ hasText: 'Needs input' })
	};
}
