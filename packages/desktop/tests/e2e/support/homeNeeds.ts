import type { Page } from '../../../../../test/support/browserTest';

/** Presses the board's "For you" number, which shows its decisions and unread updates. */
export async function openHomeNeeds(page: Page) {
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
