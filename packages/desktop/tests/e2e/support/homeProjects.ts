import { expect, type Page } from '../../../../../test/support/browserTest';

async function openNavigationTab(page: Page, name: string) {
	const sidebar = page.getByRole('navigation', { name: 'Pages', exact: true });
	const tabs = page.getByRole('navigation', { name: 'Main tabs', exact: true });
	await expect(sidebar.or(tabs)).toBeVisible();
	const navigation = (await tabs.isVisible()) ? tabs : sidebar;
	const button = navigation.getByRole('button', { name, exact: true });
	if (navigation === tabs && !(await button.isVisible())) {
		await tabs.getByText('More', { exact: true }).click();
	}
	await button.click();
}

/** Open the projects dialog from the desktop sidebar or the compact tab bar. */
export async function openHomeProjects(page: Page) {
	await openNavigationTab(page, 'Projects');
	await page.getByRole('button', { name: 'Open projects', exact: true }).click();
	const dialog = page.getByRole('dialog', { name: 'Projects', exact: true });
	await expect(dialog).toBeVisible();
	return dialog;
}

/** Open the Account section under Settings from the desktop sidebar or the compact tab bar. */
export async function openHomeAccount(page: Page) {
	await openNavigationTab(page, 'Settings');
	const account = page.getByRole('region', { name: 'Account', exact: true });
	await expect(account).toBeVisible();
	return account;
}
