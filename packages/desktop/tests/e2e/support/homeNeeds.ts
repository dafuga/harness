import type { Page } from '../../../../../test/support/browserTest';

/** Presses the board's "Needs you" number, which shows the Blocked column and what waits there. */
export async function openHomeNeeds(page: Page) {
	const numbers = page.getByRole('region', { name: 'Overall numbers', exact: true });
	const stat = numbers.locator('.hb-stat-needs');
	await stat.click();
	return {
		numbers,
		count: stat.locator('.hb-number'),
		waiting: page
			.getByRole('region', { name: 'Needs you', exact: true })
			.locator('.hb-card[data-needs]')
	};
}
