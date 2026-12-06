import { expect, type Locator, type Page } from './browserTest';

export async function verifyCommandCopy(page: Page, container: Locator, command: string) {
	await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
	await container.getByRole('button', { name: 'Copy command' }).click();
	await expect(container.getByRole('status').filter({ hasText: /^Copied$/ })).toBeVisible();
	expect(await page.evaluate(() => globalThis.navigator.clipboard.readText())).toBe(command);
}
