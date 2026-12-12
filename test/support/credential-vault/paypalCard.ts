import type { Browser, Page } from 'playwright';
import { expect } from 'vitest';
import type { PrivateBrowserExecutorOptions } from '../../../src/workflows/accounts-access/serveCredentialBroker.types';

type Driver = Pick<PrivateBrowserExecutorOptions, 'reviewedField' | 'submitField' | 'cleanup'> & {
	arm(page: Page): Promise<void>;
};
const target = 'https://www.paypal.com/myaccount/money/cards/new';

async function cardDriver(enabled?: boolean): Promise<Driver> {
	const path = '../../../deploy/container-browser/paypal-card.mjs';
	const module = await import(path);
	return module.paypalCardDriver(enabled === undefined ? {} : { enabled });
}

// Route every request locally before navigation, including the initial HTML globalThis.document.
async function form(browser: Browser, address = target) {
	const context = await browser.newContext({ offline: true, serviceWorkers: 'block' });
	let requests = 0;
	await context.route('**/*', (route) => {
		if (++requests !== 1 || route.request().url() !== address) return route.abort();
		return route.fulfill({
			contentType: 'text/html',
			body:
				'<form method="post"><input autocomplete="cc-number"><input autocomplete="cc-exp">' +
				'<input autocomplete="cc-csc"><button>Link card</button></form>' +
				'<script>document.onsubmit = e => {e.preventDefault();globalThis.document.title="submitted"}</script>'
		});
	});
	const page = await context.newPage();
	await page.goto(address);
	return { page, isolated: () => requests === 1 };
}

export async function offlinePayPal() {
	const driver = await cardDriver(true);
	const { chromium } = await import('playwright');
	const browser = await chromium.launch();
	let matched = false;
	let closed = false;
	const { page, isolated } = await form(browser);
	async function arm() {
		page.once('close', () => {
			closed = true;
		});
		await driver.arm(page);
	}
	const submit = driver.submitField;
	driver.submitField = async (scope, bytes, signal) => {
		await submit(scope, bytes, signal);
		matched =
			isolated() &&
			bytes.every((b) => b === 0) &&
			(await page.evaluate(() => {
				const expected = ['4'.repeat(16), '09/99', '123'];
				return (
					!globalThis.document.title &&
					Array.from(globalThis.document.querySelectorAll('input')).every(
						(field, i) => field.value === expected[i]
					)
				);
			}));
	};
	return { driver, arm, proved: () => matched && closed, close: () => browser.close() };
}

function syntheticBytes() {
	return Buffer.from(JSON.stringify(['4'.repeat(16), '09', '2099', '123']));
}

async function changeForm(page: Page, mode: string) {
	if (mode === 'method')
		await page.locator('form').evaluate((el) => el.setAttribute('method', 'get'));
	if (mode === 'action')
		await page.locator('form').evaluate((el) => el.setAttribute('action', '/checkout'));
	if (mode === 'hidden')
		await page
			.locator('input')
			.first()
			.evaluate((el) => el.setAttribute('hidden', ''));
	if (mode === 'fields')
		await page
			.locator('input')
			.first()
			.evaluate((el) => el.setAttribute('autocomplete', 'off'));
	if (mode === 'replace')
		await page.evaluate(() =>
			globalThis.document.forms[0].replaceWith(globalThis.document.forms[0].cloneNode(true))
		);
	if (mode === 'path') await page.evaluate(() => globalThis.history.pushState({}, '', '/checkout'));
	if (mode === 'navigation') await page.goto('about:blank');
}

async function refuse(browser: Browser, mode: string) {
	const driver = await cardDriver(true);
	const { page } = await form(browser);
	await driver.arm(page);
	const scope = driver.reviewedField()!;
	const signal = new AbortController();
	const bytes = syntheticBytes();
	await changeForm(page, mode);
	if (mode === 'cancel') signal.abort();
	if (mode === 'payload') bytes.fill(0);
	const altered = mode === 'scope' ? { ...scope, tabId: 'other' } : scope;
	await expect(driver.submitField(altered, bytes, signal.signal)).rejects.toThrow(
		'Private card fill unavailable'
	);
	expect(driver.reviewedField()).toBeUndefined();
	expect(bytes.every((b) => b === 0)).toBe(true);
	expect(
		await page
			.locator('input')
			.evaluateAll((nodes) => nodes.every((el) => !(el as HTMLInputElement).value))
	).toBe(true);
	await driver.cleanup.disposeForm();
	expect(page.isClosed()).toBe(true);
	expect(await driver.cleanup.verifyResult()).toBe(false);
}

export async function checkCardGuards() {
	const { chromium } = await import('playwright');
	const browser = await chromium.launch();
	try {
		const disabled = await cardDriver();
		const { page } = await form(browser);
		await expect(disabled.arm(page)).rejects.toThrow('Private card fill unavailable');
		expect(disabled.reviewedField()).toBeUndefined();
		await page.context().close();
		for (const address of [
			target + '?next=pay',
			target.replace('paypal.com', 'paypal.com.invalid')
		]) {
			const wrong = await form(browser, address);
			await expect((await cardDriver(true)).arm(wrong.page)).rejects.toThrow(
				'Private card fill unavailable'
			);
			expect(wrong.page.isClosed()).toBe(true);
		}
		for (const mode of [
			'method',
			'action',
			'hidden',
			'fields',
			'replace',
			'path',
			'navigation',
			'payload',
			'scope',
			'cancel'
		])
			await refuse(browser, mode);
	} finally {
		await browser.close();
	}
}
