import { expect, type Page } from '../../../../../test/support/browserTest';

/** Reads the Needs you summary count on Home, then opens Tasks to inspect the Needs you column. */
export async function openHomeNeeds(page: Page) {
	const summary = page.getByText(/^\s*\d+\s+tasks?\s+needs?\s+you\b/);
	await expect(summary).toBeVisible({ timeout: 15_000 });
	const countText = ((await summary.textContent()) ?? '').trim().match(/^(\d+)\b/)?.[1] ?? '';
	const homeNeeds = page.getByRole('region', { name: 'Needs you', exact: true });
	await expect(homeNeeds).toBeVisible();
	const homeNeedsText = (await homeNeeds.textContent()) ?? '';
	await homeNeeds.getByRole('button', { name: 'Open the board', exact: true }).click();
	const list = page
		.locator('[data-harness-component="task-board"]')
		.getByRole('region', { name: 'Needs you', exact: true });
	await expect(list).toBeVisible();
	return {
		countText,
		homeNeedsText,
		list,
		waiting: list.locator('article').filter({ hasText: 'Needs input' })
	};
}
