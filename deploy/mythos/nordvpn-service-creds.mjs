#!/usr/bin/env node
import { Buffer } from 'node:buffer';
import process from 'node:process';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const NORD_ACCOUNT_ORIGIN = 'https://my.nordaccount.com';
const MANUAL_SETUP_URL = `${NORD_ACCOUNT_ORIGIN}/dashboard/nordvpn/manual-setup/`;

async function readStdinJson() {
	const chunks = [];
	for await (const chunk of process.stdin) chunks.push(Buffer.from(chunk));
	const raw = Buffer.concat(chunks).toString('utf8').trim();
	return raw ? JSON.parse(raw) : {};
}

async function loadPlaywright() {
	try {
		return await import('playwright');
	} catch {
		return await import('/Users/danielfugere/.local/state/credential-broker/releases/e225bb9dbf/node_modules/playwright/index.mjs');
	}
}

function defaultAccountEmail() {
	const nordFile = join(homedir(), '.credential-broker', 'nordvpn-account.json');
	const fallback = join(homedir(), '.credential-broker', 'google-account.json');
	const target = existsSync(nordFile) ? nordFile : fallback;
	if (!existsSync(target)) return '';
	const parsed = JSON.parse(readFileSync(target, 'utf8'));
	return typeof parsed?.email === 'string' ? parsed.email : '';
}

function storeInSecretStore(creds) {
	const harnessBin = join(
		homedir(),
		'.local',
		'state',
		'harness',
		'tracker-native',
		'tools',
		'harness'
	);
	const res = spawnSync(harnessBin, ['mythos', 'store-nordvpn'], {
		input: JSON.stringify(creds) + '\n',
		stdio: ['pipe', 'ignore', 'ignore'],
		timeout: 15_000
	});
	if (res.status !== 0) {
		throw new Error('Failed to store NordVPN service credentials in secret store.');
	}
}

async function run() {
	const secret = await readStdinJson();
	const email = secret.username || defaultAccountEmail();
	const password = secret.password;
	secret.password = '';
	if (!email || !password) {
		throw new Error('NordVPN vault payload requires username/email and password.');
	}
	const pw = await loadPlaywright();
	const browser = await pw.chromium.launch({ headless: true });
	const context = await browser.newContext({ acceptDownloads: false });
	const page = await context.newPage();
	try {
		await page.goto(NORD_ACCOUNT_ORIGIN, { waitUntil: 'domcontentloaded', timeout: 25_000 });
		const emailField = page
			.locator('input[type="email"], input[name*="email" i], input[name*="username" i]')
			.first();
		if (await emailField.isVisible({ timeout: 8_000 }).catch(() => false)) {
			await emailField.fill(email, { timeout: 5_000 });
			await page
				.getByRole('button', { name: /continue|next|log in|sign in/i })
				.first()
				.click({ timeout: 5_000 });
		}
		const passField = page.locator('input[type="password"]').first();
		await passField.waitFor({ state: 'visible', timeout: 15_000 });
		await passField.fill(password, { timeout: 5_000 });
		await page
			.getByRole('button', { name: /log in|sign in|continue/i })
			.first()
			.click({ timeout: 5_000 });
		await page.waitForURL((u) => u.pathname.startsWith('/dashboard'), { timeout: 25_000 });

		const bodyText = await page
			.locator('body')
			.innerText()
			.catch(() => '');
		const paymentFailed = /payment failed[^\n]*/i.exec(bodyText)?.[0] ?? null;

		await page.goto(MANUAL_SETUP_URL, { waitUntil: 'domcontentloaded', timeout: 25_000 });
		const serviceBtn = page
			.getByRole('button', { name: /service credentials|set up nordvpn manually/i })
			.first();
		if (await serviceBtn.isVisible({ timeout: 8_000 }).catch(() => false)) {
			await serviceBtn.click({ timeout: 5_000 });
		}
		const userInput = page.locator('[data-testid*="username" i] input, input[readonly]').nth(0);
		const passInput = page.locator('[data-testid*="password" i] input, input[readonly]').nth(1);
		await userInput.waitFor({ state: 'visible', timeout: 15_000 });
		const openvpnUser = (
			(await userInput.inputValue().catch(() => '')) ||
			(await userInput.textContent()) ||
			''
		).trim();
		const openvpnPassword = (
			(await passInput.inputValue().catch(() => '')) ||
			(await passInput.textContent()) ||
			''
		).trim();
		if (!openvpnUser || !openvpnPassword) {
			throw new Error('Could not read NordVPN service credentials from manual setup page.');
		}
		storeInSecretStore({ openvpnUser, openvpnPassword });
		process.stdout.write(JSON.stringify({ ok: true, paymentNotice: paymentFailed }) + '\n');
	} finally {
		await context.close().catch(() => undefined);
		await browser.close().catch(() => undefined);
	}
}

run().catch((err) => {
	process.stderr.write(`${err.message}\n`);
	process.exitCode = 1;
});
