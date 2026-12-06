#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import process from 'node:process';
import { URL } from 'node:url';
import { parseArgs as parseCliArgs } from 'node:util';
import { assertCdpChromeRoutedViaProxy, loadPlaywright } from './chrome-pac.mjs';
import { completePhoneTapReauth } from './google-phone-reauth.mjs';

const WORKSPACE_ID = 'wrkspc_01BPM7RuQsepoerUaab8vQPh';
const WORKSPACE_NAME = 'Mythos security research';
const DEFAULT_KEYS_URL = 'https://platform.claude.com/settings/keys';
const DEFAULT_COUNTRY_URL = 'https://ipinfo.io/country';
const EXIT_REAUTH_REQUIRED = 74;

function parseArgs(argv) {
	const { values } = parseCliArgs({
		args: argv,
		options: {
			mode: { type: 'string', default: 'create' },
			proxy: { type: 'string', default: 'http://127.0.0.1:18888' },
			'profile-dir': { type: 'string', default: process.env.MYTHOS_CONSOLE_PROFILE ?? '' },
			'cdp-url': { type: 'string', default: process.env.MYTHOS_CONSOLE_CDP ?? '' },
			'keys-url': { type: 'string', default: process.env.MYTHOS_KEYS_URL ?? DEFAULT_KEYS_URL },
			'country-url': {
				type: 'string',
				default: process.env.MYTHOS_COUNTRY_URL ?? DEFAULT_COUNTRY_URL
			},
			'key-name': {
				type: 'string',
				default: `mythos-runner-${new Date().toISOString().slice(0, 10)}`
			},
			'revoke-id': { type: 'string', default: '' },
			email: { type: 'string', default: 'danielfugere28@gmail.com' },
			'alert-item': { type: 'string', default: process.env.MYTHOS_ALERT_ITEM ?? '' }
		}
	});
	return {
		mode: values.mode,
		proxy: values.proxy,
		profileDir: values['profile-dir'],
		cdpUrl: values['cdp-url'] || (values['profile-dir'] ? '' : 'http://127.0.0.1:9333'),
		keysUrl: values['keys-url'],
		countryUrl: values['country-url'],
		keyName: values['key-name'],
		revokeKeyId: values['revoke-id'],
		email: values.email,
		alertItem: values['alert-item']
	};
}

function verifyProxyCanada(proxy, countryUrl) {
	const country = execFileSync('curl', ['-fsS', '--max-time', '10', '--proxy', proxy, countryUrl], {
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'ignore']
	}).trim();
	if (country !== 'CA') {
		throw new Error(
			`Refusing Console action: proxy exit country is ${country || 'unknown'}, expected CA.`
		);
	}
}

async function openContext(pw, opts) {
	if (opts.cdpUrl) {
		assertCdpChromeRoutedViaProxy(opts.cdpUrl, opts.proxy);
		const browser = await pw.chromium.connectOverCDP(opts.cdpUrl);
		const context = browser.contexts()[0];
		if (!context) {
			await browser.close().catch(() => undefined);
			throw new Error('No browser context on CDP endpoint.');
		}
		const page = await context.newPage();
		return {
			context,
			page,
			close: async () => {
				await page.close().catch(() => undefined);
				await browser.close().catch(() => undefined);
			}
		};
	}
	const context = await pw.chromium.launchPersistentContext(opts.profileDir, {
		headless: true,
		proxy: { server: opts.proxy },
		args: ['--no-first-run', '--no-default-browser-check']
	});
	return {
		context,
		page: context.pages()[0] ?? (await context.newPage()),
		close: () => context.close()
	};
}

async function ensureSignedIn(page, opts) {
	await page.goto(opts.keysUrl, { waitUntil: 'domcontentloaded', timeout: 30_000 });
	await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => undefined);
	const expectedHost = new URL(opts.keysUrl).hostname;
	const current = new URL(page.url());
	if (current.hostname === expectedHost && !current.pathname.startsWith('/login')) return;
	try {
		await completePhoneTapReauth(page, opts);
	} catch (error) {
		const reason = error instanceof Error ? error.message : 'Anthropic Console session expired.';
		process.stdout.write(JSON.stringify({ status: 'reauth-required', reason }) + '\n');
		process.exit(EXIT_REAUTH_REQUIRED);
	}
}

async function selectDialogOption(page, dialog, comboIndex, optionPattern) {
	const select = dialog.getByRole('combobox').nth(comboIndex);
	if (!(await select.isVisible({ timeout: 1000 }).catch(() => false))) return;
	await select.click({ timeout: 5_000 });
	const option = page.getByRole('option', { name: optionPattern }).first();
	if (await option.isVisible({ timeout: 3000 }).catch(() => false)) {
		await option.click({ timeout: 5_000 });
	}
}

async function createWorkspaceKey(page, keyName) {
	await page
		.getByRole('button', { name: /Create Key/iu })
		.first()
		.click({ timeout: 10_000 });
	const dialog = page.getByRole('dialog').last();
	await dialog.waitFor({ state: 'visible', timeout: 10_000 });
	await selectDialogOption(page, dialog, 0, new RegExp(WORKSPACE_NAME, 'i'));
	await selectDialogOption(page, dialog, 1, /7\s*days?/iu);
	const nameInput = dialog.getByRole('textbox').first();
	await nameInput.fill(keyName, { timeout: 5_000 });
	let createdKeyId = '';
	const responsePromise = page.waitForResponse(
		(res) => res.url().includes('/api_keys') && res.request().method() === 'POST',
		{ timeout: 15_000 }
	);
	await dialog
		.getByRole('button', { name: /Add|Create/iu })
		.last()
		.click({ timeout: 10_000 });
	const res = await responsePromise.catch(() => null);
	if (res?.ok()) {
		const body = await res.json().catch(() => null);
		if (body?.id) createdKeyId = String(body.id);
	}
	const secretLocator = dialog
		.locator('input[readonly], code, pre')
		.filter({ hasText: /sk-ant-/ })
		.first();
	await secretLocator.waitFor({ state: 'visible', timeout: 10_000 });
	const raw =
		(await secretLocator.getAttribute('value')) ?? (await secretLocator.textContent()) ?? '';
	const secret = raw.trim();
	if (!/^sk-ant-(?!admin)[A-Za-z0-9_-]{20,}$/u.test(secret)) {
		throw new Error('Captured key did not match Anthropic workspace API key format.');
	}
	process.stdout.write(
		JSON.stringify({
			status: 'created',
			workspaceId: WORKSPACE_ID,
			keyId: createdKeyId || `console-${Date.now()}`,
			secret
		}) + '\n'
	);
}

async function revokeWorkspaceKey(page, keyId) {
	if (!keyId) throw new Error('Missing --revoke-id.');
	const rowBtn = page
		.locator(`[data-key-id="${keyId}"] button, tr:has-text("${keyId}") button`)
		.filter({ hasText: /revoke|disable|delete/iu })
		.first();
	if (await rowBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
		await rowBtn.click({ timeout: 5_000 });
		const confirm = page
			.getByRole('dialog')
			.last()
			.getByRole('button', { name: /revoke|confirm|delete/iu })
			.last();
		if (await confirm.isVisible({ timeout: 3000 }).catch(() => false)) {
			await confirm.click({ timeout: 5_000 });
		}
		process.stdout.write(JSON.stringify({ status: 'revoked', keyId, via: 'ui' }) + '\n');
		return;
	}
	const result = await page.evaluate(async (id) => {
		const res = await globalThis.fetch(`/api/organizations/api_keys/${encodeURIComponent(id)}`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ status: 'inactive' })
		});
		return { ok: res.ok, status: res.status };
	}, keyId);
	if (!result.ok) throw new Error(`Console key revocation returned HTTP ${result.status}.`);
	process.stdout.write(JSON.stringify({ status: 'revoked', keyId, via: 'console-api' }) + '\n');
}

const opts = parseArgs(process.argv.slice(2));
verifyProxyCanada(opts.proxy, opts.countryUrl);
const pw = await loadPlaywright();
const session = await openContext(pw, opts);
try {
	await ensureSignedIn(session.page, opts);
	if (opts.mode === 'check') {
		process.stdout.write(JSON.stringify({ status: 'signed-in', workspaceId: WORKSPACE_ID }) + '\n');
	} else if (opts.mode === 'revoke') {
		await revokeWorkspaceKey(session.page, opts.revokeKeyId);
	} else {
		await createWorkspaceKey(session.page, opts.keyName);
	}
} finally {
	await session.close().catch(() => undefined);
}
