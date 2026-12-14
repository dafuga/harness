import { expect, type Page } from '../../../../test/support/browserTest';
import type { Call, Phone } from './ui-remote-phone.spec.types';

export const made = async (page: Page, op: string) =>
	(await page.evaluate(() => (window as unknown as { __calls: Call[] }).__calls)).filter(
		(call) => call.op === op
	);
/** What the native plugin would announce by itself: approval, loss of the host, revocation. */
export const announce = (page: Page, state: string) =>
	page.evaluate((value) => (window as unknown as Phone).__remotePhone.set(value), state);
export const computer = (page: Page) => page.getByRole('region', { name: 'Computer connection' });
export const projects = (page: Page) =>
	page.getByRole('button', { name: /^Open (?:Alpha|Beta|Gamma)$/ });
export const message = (page: Page) => page.getByRole('textbox', { name: 'Message', exact: true });
export const fits = (page: Page) =>
	page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
export const home = (page: Page) => page.getByRole('heading', { name: 'Home', exact: true });
export async function openConnection(page: Page) {
	const account = page.getByRole('button', { name: 'Account', exact: true });
	if ((await account.getAttribute('aria-expanded')) !== 'true') await account.click();
	await page.getByRole('button', { name: 'Connection', exact: true }).click();
	return page.getByRole('dialog', { name: 'Connection', exact: true });
}

import { hostName } from './ui-remote-phone-fixture';

export async function expectComputerChoices(page: Page) {
	const panel = computer(page);
	await expect(panel.getByRole('button', { name: `Connect to ${hostName}` })).toBeVisible();
	await expect(panel.getByRole('button', { name: 'Connect to Studio Mac' })).toBeVisible();
	await expect(panel.getByRole('textbox')).toHaveCount(0);
	await expect(panel.getByRole('button', { name: /Scan|QR code/ })).toHaveCount(0);
	expect(await fits(page)).toBe(true);
}
