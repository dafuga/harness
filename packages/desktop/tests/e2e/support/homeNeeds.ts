import type { Page } from '../../../../../test/support/browserTest';

/** Opens Tasks and presses its For you count to show the waiting items. */
export async function openHomeNeeds(page: Page) {
	await page.getByRole('button', { name: /^Tasks(?: \d+)?$/ }).click();
	const numbers = page.getByRole('region', { name: 'Overall numbers', exact: true });
	const stat = numbers.locator('.hb-stat-needs');
	await stat.click();
	return {
		numbers,
		count: stat.locator('.hb-number'),
		waiting: page
			.getByRole('region', { name: 'For you', exact: true })
			.locator('.hb-card[data-needs]')
	};
}
