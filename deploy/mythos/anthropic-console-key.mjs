#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import process from 'node:process';
import { URL } from 'node:url';
import {
	assertCdpChromeRoutedViaProxy,
	loadPlaywright,
	lookupConsoleKeyHint,
	parseConsoleArgs,
	readCreatedSecret,
	revokeKeyViaConsoleApi
} from './chrome-pac.mjs';
import { completePhoneTapReauth } from './google-phone-reauth.mjs';

const WORKSPACE_ID = 'wrkspc_01BPM7RuQsepoerUaab8vQPh';
const WORKSPACE_NAME = 'Mythos security research';
const EXIT_REAUTH_REQUIRED = 74;
const KEY_RE = /sk-ant-(?!admin)[A-Za-z0-9_-]{25,}/u;
const ORG_ID = '2e31626c-a1b3-44d0-b9f3-36f36b614516';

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

async function selectComboOption(page, dialog, comboPattern, optionPattern) {
	const combos = dialog.locator('[role="combobox"]:visible');
	const count = await combos.count();
	for (let i = 0; i < count; i++) {
		const combo = combos.nth(i);
		const text = (await combo.textContent().catch(() => '')) || '';
		if (!comboPattern.test(text)) continue;
		await combo.click({ timeout: 5_000 });
		const option = page.getByRole('option', { name: optionPattern }).first();
		await option.waitFor({ state: 'visible', timeout: 5_000 });
		await option.click({ timeout: 5_000 });
		return;
	}
}

async function createWorkspaceKey(page, keyName) {
	await page
		.getByRole('button', { name: /Create Key/iu })
		.first()
		.click({ timeout: 10_000 });
	const contBtn = page.getByRole('button', { name: /continue with an api key/iu }).first();
	const nameInput = page.getByRole('dialog').last().getByRole('textbox').first();
	await contBtn.or(nameInput).waitFor({ state: 'visible', timeout: 10_000 });
	if (await contBtn.isVisible().catch(() => false)) await contBtn.click({ timeout: 5_000 });
	await nameInput.waitFor({ state: 'visible', timeout: 10_000 });
	const formDialog = page.getByRole('dialog').last();
	await selectComboOption(
		page,
		formDialog,
		/workspace|organization|default/iu,
		new RegExp(WORKSPACE_NAME, 'i')
	);
	await selectComboOption(page, formDialog, /days?|month|never|expir/iu, /7\s*days?/iu);
	await nameInput.fill(keyName, { timeout: 5_000 });
	let createdKeyId = '';
	let bodySecret = '';
	const responsePromise = page
		.waitForResponse(
			(res) => /api[_-]?keys/i.test(res.url()) && res.request().method() === 'POST',
			{ timeout: 10_000 }
		)
		.catch(() => null);
	await formDialog
		.getByRole('button', { name: /Add|Create/iu })
		.last()
		.click({ timeout: 10_000 });
	const res = await responsePromise;
	if (res?.ok()) {
		const body = await res.json().catch(() => null);
		if (body?.id) createdKeyId = String(body.id);
		const candidate = body?.raw_key ?? body?.secret ?? body?.key ?? '';
		if (typeof candidate === 'string' && KEY_RE.test(candidate.trim()))
			bodySecret = candidate.trim();
	}
	const secret = bodySecret || (await readCreatedSecret(page));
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
	const hint = await lookupConsoleKeyHint(page, ORG_ID, keyId);
	const rowSel = hint
		? `tr:has-text("${hint}")`
		: `[data-key-id="${keyId}"], tr:has-text("${keyId}")`;
	const directBtn = page
		.locator(`${rowSel} button`)
		.filter({ hasText: /revoke|disable|delete/iu })
		.first();
	const moreBtn = page.locator(`${rowSel} button[aria-label^="More actions"]`).first();
	if (
		await directBtn
			.waitFor({ state: 'visible', timeout: 2000 })
			.then(() => true)
			.catch(() => false)
	) {
		await directBtn.click({ timeout: 5_000 });
	} else if (
		await moreBtn
			.waitFor({ state: 'visible', timeout: 2000 })
			.then(() => true)
			.catch(() => false)
	) {
		await moreBtn.click({ timeout: 5_000 });
		const item = page
			.getByRole('menuitem', { name: /delete api key|disable api key|revoke/iu })
			.first();
		await item.waitFor({ state: 'visible', timeout: 5_000 });
		await item.click({ timeout: 5_000 });
	} else {
		await revokeKeyViaConsoleApi(page, ORG_ID, keyId);
		process.stdout.write(JSON.stringify({ status: 'revoked', keyId, via: 'console-api' }) + '\n');
		return;
	}
	const confirm = page
		.locator('[role="alertdialog"], [role="dialog"]')
		.last()
		.getByRole('button', { name: /revoke|confirm|delete/iu })
		.last();
	if (
		await confirm
			.waitFor({ state: 'visible', timeout: 3000 })
			.then(() => true)
			.catch(() => false)
	) {
		await confirm.click({ timeout: 5_000 });
		await page.waitForTimeout(1000);
	}
	process.stdout.write(JSON.stringify({ status: 'revoked', keyId, via: 'ui' }) + '\n');
}

const opts = parseConsoleArgs(process.argv.slice(2));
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
