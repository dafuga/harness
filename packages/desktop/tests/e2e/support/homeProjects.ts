import { expect, type Page } from '../../../../../test/support/browserTest';

/** The board Home of both apps keeps projects behind its "Projects" page. */
export async function openHomeProjects(page: Page) {
	const dialog = page.getByRole('dialog', { name: 'Projects', exact: true });
	await page.getByRole('navigation', { name: 'Pages' }).getByText('Projects').click();
	await expect(dialog).toBeVisible();
	return dialog;
}
