#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { setTimeout as delay } from 'node:timers/promises';
import { URL } from 'node:url';
import { parseArgs } from 'node:util';
import { loadPlaywright } from './chrome-pac.mjs';
import { completePhoneTapReauth } from './google-phone-reauth.mjs';

const KEYCHAIN_BIN = join(homedir(), '.harness', 'mythos', 'bin', 'mythos-keychain');
const STATUS_DIR = join(homedir(), '.harness', 'mythos');
const DEFAULT_CODE_FILE = join(STATUS_DIR, 'nordvpn-email-code');
const DASHBOARD_URL = 'https://my.nordaccount.com/dashboard/nordvpn/';
const CREDENTIALS_PATH = '/dashboard/nordvpn/manual-configuration/service-credentials/';
const CODE_PATH = '/login/incremental/code';

function storeNordVpnKeychain(creds) {
	mkdirSync(STATUS_DIR, { recursive: true, mode: 0o700 });
	const res = spawnSync(KEYCHAIN_BIN, ['set', 'harness.mythos.nordvpn', 'canada'], {
		input: JSON.stringify(creds) + '\n',
		stdio: ['pipe', 'ignore', 'ignore'],
		timeout: 15_000
	});
	if (res.status !== 0) {
		throw new Error('Failed to store NordVPN service credentials in Keychain.');
	}
}

function recordAccountStatus(paymentNotice, statusLines) {
	mkdirSync(STATUS_DIR, { recursive: true, mode: 0o700 });
	writeFileSync(
		join(STATUS_DIR, 'nordvpn-account-status.json'),
		JSON.stringify({ checkedAt: new Date().toISOString(), paymentNotice, statusLines }, null, 2) +
			'\n',
		{ mode: 0o600 }
	);
}

function readCodeFileOnce(codeFile) {
	if (!existsSync(codeFile)) return null;
	const st = statSync(codeFile);
	if (!st.isFile() || (st.mode & 0o077) !== 0) {
		throw new Error(`Email code file ${codeFile} must be a regular mode-0600 file.`);
	}
	const code = readFileSync(codeFile, 'utf8').trim();
	unlinkSync(codeFile);
	if (!/^\d{6}$/u.test(code)) {
		throw new Error('NordVPN email verification code must be 6 digits.');
	}
	return code;
}

async function waitForEmailCode(codeFile, timeoutMs = 300_000) {
	const deadline = Date.now() + timeoutMs;
	while (Date.now() < deadline) {
		const code = readCodeFileOnce(codeFile);
		if (code) return code;
		await delay(500);
	}
	throw new Error(`Timed out waiting for 6-digit NordVPN email verification code at ${codeFile}.`);
}

async function fillVerificationCode(page, code) {
	const digits = page.locator('input[name^="Digit "]:visible');
	await digits.first().waitFor({ state: 'visible', timeout: 15_000 });
	if ((await digits.count()) !== 6) {
		throw new Error('Expected 6 visible NordVPN verification digit inputs.');
	}
	for (let i = 0; i < 6; i++) {
		try {
			await digits.nth(i).focus({ timeout: 5_000 });
			await page.keyboard.type(code[i]);
		} catch {
			throw new Error(`Failed entering NordVPN verification digit ${i + 1}.`);
		}
	}
}

async function extractCredentials(page) {
	const passField = page.locator('[data-testid="AuthorizedCard__password"]').first();
	if (await passField.isVisible({ timeout: 10_000 }).catch(() => false)) {
		const userField = page.locator('.AuthorizedCard__input-field:not(input)').first();
		const openvpnUser = ((await userField.textContent()) || '').trim();
		const openvpnPassword = ((await passField.inputValue()) || '').trim();
		if (openvpnUser && openvpnPassword) return { openvpnUser, openvpnPassword };
	}
	const inputs = page.locator('input[readonly]:visible, code:visible, pre:visible');
	await inputs.first().waitFor({ state: 'visible', timeout: 15_000 });
	const read = async (idx) =>
		(
			(await inputs
				.nth(idx)
				.inputValue()
				.catch(() => '')) ||
			(await inputs.nth(idx).textContent()) ||
			''
		).trim();
	const [openvpnUser, openvpnPassword] = [await read(0), await read(1)];
	if (!openvpnUser || !openvpnPassword) {
		throw new Error('Could not read NordVPN service credentials from dashboard.');
	}
	return { openvpnUser, openvpnPassword };
}

async function main() {
	const { values } = parseArgs({
		options: {
			'cdp-url': { type: 'string', default: 'http://127.0.0.1:9333' },
			'code-file': { type: 'string', default: DEFAULT_CODE_FILE },
			'wait-ms': { type: 'string', default: '300000' }
		}
	});
	const pw = await loadPlaywright();
	const browser = await pw.chromium.connectOverCDP(values['cdp-url']);
	const ctx = browser.contexts()[0];
	if (!ctx) throw new Error('No browser context on CDP endpoint.');
	const page = await ctx.newPage();
	try {
		await page.goto(DASHBOARD_URL, { waitUntil: 'domcontentloaded', timeout: 20_000 });
		await page.waitForTimeout(2000);
		if (!new URL(page.url()).pathname.startsWith('/dashboard')) {
			const googleLink = page
				.locator('a, button')
				.filter({ hasText: /sign in with google/iu })
				.first();
			if (await googleLink.isVisible({ timeout: 10_000 }).catch(() => false)) {
				await googleLink.click({ timeout: 10_000 });
				await page
					.waitForURL(
						(u) => {
							const parsed = new URL(u);
							return (
								parsed.hostname === 'accounts.google.com' ||
								parsed.pathname.startsWith('/dashboard')
							);
						},
						{ timeout: 15_000 }
					)
					.catch(() => undefined);
			}
			await completePhoneTapReauth(page, {
				keysUrl: DASHBOARD_URL,
				email: 'danielfugere28@gmail.com'
			});
			await page.waitForURL((u) => new URL(u).pathname.startsWith('/dashboard'), {
				timeout: 20_000
			});
		}
		if (!new URL(page.url()).pathname.startsWith('/dashboard')) {
			throw new Error('Chrome 9333 is not signed into my.nordaccount.com.');
		}
		const statusInfo = await page.evaluate(() => {
			const lines = (globalThis.document.body?.innerText || '')
				.split('\n')
				.filter((l) => /payment|failed|past due|renew|expired/i.test(l))
				.slice(0, 10);
			return { paymentNotice: lines.find((l) => /payment failed/i.test(l)) ?? null, lines };
		});
		recordAccountStatus(statusInfo.paymentNotice, statusInfo.lines);

		await page
			.locator('a[href="/dashboard/nordvpn/manual-configuration/server-recommendation/"]')
			.locator('visible=true')
			.first()
			.click({ timeout: 10_000 });
		await page
			.locator(`a[href="${CREDENTIALS_PATH}"]`)
			.locator('visible=true')
			.first()
			.click({ timeout: 10_000 });
		await page.waitForTimeout(2000);

		const verifyLink = page
			.locator(`a[href="${CREDENTIALS_PATH}authorize/"]`)
			.locator('visible=true')
			.first();
		if (await verifyLink.isVisible({ timeout: 3_000 }).catch(() => false)) {
			await verifyLink.click({ timeout: 10_000 });
			await page.waitForURL((u) => new URL(u).pathname === CODE_PATH, { timeout: 15_000 });
			await page
				.locator('input[name^="Digit "]:visible')
				.first()
				.waitFor({ state: 'visible', timeout: 15_000 });
			process.stdout.write(
				JSON.stringify({ status: 'email-code-required', codeFile: values['code-file'] }) + '\n'
			);
			const code = await waitForEmailCode(values['code-file'], Number(values['wait-ms']));
			await fillVerificationCode(page, code);
			await page.waitForURL((u) => new URL(u).pathname === CREDENTIALS_PATH, { timeout: 20_000 });
		}

		const creds = await extractCredentials(page);
		storeNordVpnKeychain(creds);
		process.stdout.write(
			JSON.stringify({
				status: 'stored',
				service: 'harness.mythos.nordvpn',
				paymentNotice: statusInfo.paymentNotice
			}) + '\n'
		);
	} finally {
		await page.close().catch(() => undefined);
		await browser.close().catch(() => undefined);
	}
}

await main();
