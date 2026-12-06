#!/usr/bin/env node
import { execFileSync } from 'node:child_process';

const WORKSPACE_ID = 'wrkspc_01BPM7RuQsepoerUaab8vQPh';
const WORKSPACE_NAME = 'Mythos security research';
const KEYS_URL = 'https://platform.claude.com/settings/keys';
const EXIT_REAUTH_REQUIRED = 74;

function parseArgs(argv) {
	const result = {
		mode: 'create',
		proxy: 'http://127.0.0.1:18888',
		profileDir: process.env.MYTHOS_CONSOLE_PROFILE ?? '',
		cdpUrl: process.env.MYTHOS_CONSOLE_CDP ?? '',
		keyName: `mythos-runner-${new Date().toISOString().slice(0, 10)}`,
		revokeKeyId: ''
	};
	for (let i = 0; i < argv.length; i++) {
		const arg = argv[i];
		if (arg === '--mode' && argv[i + 1]) result.mode = argv[++i];
		else if (arg === '--proxy' && argv[i + 1]) result.proxy = argv[++i];
		else if (arg === '--profile-dir' && argv[i + 1]) result.profileDir = argv[++i];
		else if (arg === '--cdp-url' && argv[i + 1]) result.cdpUrl = argv[++i];
		else if (arg === '--key-name' && argv[i + 1]) result.keyName = argv[++i];
		else if (arg === '--revoke-id' && argv[i + 1]) result.revokeKeyId = argv[++i];
	}
	return result;
}

function verifyProxyCanada(proxy) {
	const country = execFileSync(
		'curl',
		['-fsS', '--max-time', '10', '--proxy', proxy, 'https://ipinfo.io/country'],
		{ encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
	).trim();
	if (country !== 'CA') {
		throw new Error(
			`Refusing Console action: proxy exit country is ${country || 'unknown'}, expected CA.`
		);
	}
}

async function loadPlaywright() {
	try {
		return await import('playwright');
	} catch {
		return await import('/Users/danielfugere/.local/state/credential-broker/releases/e225bb9dbf/node_modules/playwright/index.mjs');
	}
}

async function openContext(pw, opts) {
	if (opts.cdpUrl) {
		const browser = await pw.chromium.connectOverCDP(opts.cdpUrl);
		const context = browser.contexts()[0];
		if (!context) throw new Error('No browser context on CDP endpoint.');
		return { context, page: await context.newPage(), close: () => browser.close() };
	}
	if (!opts.profileDir) {
		throw new Error('Provide --profile-dir or --cdp-url for Anthropic Console automation.');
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

async function ensureSignedIn(page) {
	await page.goto(KEYS_URL, { waitUntil: 'domcontentloaded', timeout: 30_000 });
	await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => undefined);
	const current = new URL(page.url());
	if (current.hostname !== 'platform.claude.com' || current.pathname.startsWith('/login')) {
		process.stdout.write(
			JSON.stringify({ status: 'reauth-required', reason: 'Anthropic Console session expired.' }) +
				'\n'
		);
		process.exit(EXIT_REAUTH_REQUIRED);
	}
}

async function createWorkspaceKey(page, keyName) {
	await page
		.getByRole('button', { name: /Create Key/iu })
		.first()
		.click({ timeout: 10_000 });
	const dialog = page.getByRole('dialog').last();
	await dialog.waitFor({ state: 'visible', timeout: 10_000 });
	const wsSelect = dialog.getByRole('combobox').first();
	if (await wsSelect.count()) {
		await wsSelect.click({ timeout: 5_000 });
		await page
			.getByRole('option', { name: new RegExp(WORKSPACE_NAME, 'i') })
			.first()
			.click({ timeout: 5_000 });
	}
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
	const result = await page.evaluate(async (id) => {
		const res = await fetch(`/api/organizations/api_keys/${encodeURIComponent(id)}`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ status: 'inactive' })
		});
		return { ok: res.ok, status: res.status };
	}, keyId);
	if (!result.ok) throw new Error(`Console key revocation returned HTTP ${result.status}.`);
	process.stdout.write(JSON.stringify({ status: 'revoked', keyId }) + '\n');
}

const opts = parseArgs(process.argv.slice(2));
verifyProxyCanada(opts.proxy);
const pw = await loadPlaywright();
const session = await openContext(pw, opts);
try {
	await ensureSignedIn(session.page);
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
