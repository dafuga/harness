import { expect, type Page } from '../../../../../test/support/browserTest';

/** Open the projects dialog from the desktop sidebar or the compact tab bar. */
export async function openHomeProjects(page: Page) {
	const sidebar = page.getByRole('navigation', { name: 'Pages', exact: true });
	const tabs = page.getByRole('navigation', { name: 'Main tabs', exact: true });
	await expect(sidebar.or(tabs)).toBeVisible();
	const navigation = (await tabs.isVisible()) ? tabs : sidebar;
	if (navigation === tabs) await tabs.getByText('More', { exact: true }).click();
	await navigation.getByRole('button', { name: 'Projects', exact: true }).click();
	await page.getByRole('button', { name: 'Open projects', exact: true }).click();
	const dialog = page.getByRole('dialog', { name: 'Projects', exact: true });
	await expect(dialog).toBeVisible();
	return dialog;
}
