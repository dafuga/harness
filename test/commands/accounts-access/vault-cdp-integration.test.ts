import { execFile } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { createServer as createNetServer } from 'node:net';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { chromium } from '@playwright/test';
import { afterAll, afterEach, expect, test } from 'vitest';
import { createTempDirectory } from '../../support/temporary';
import { sha256, startFixtureSite } from '../../support/credential-vault/cdpFixtureSite';

const execFileAsync = promisify(execFile);
const root = await createTempDirectory('vault-pwd-e2e-', '/tmp');
const closers: (() => Promise<void>)[] = [];

afterEach(async () => {
	await Promise.all(closers.splice(0).map((close) => close()));
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

function freePort(): Promise<number> {
	return new Promise((resolve, reject) => {
		const srv = createNetServer();
		srv.once('error', reject);
		srv.listen(0, '127.0.0.1', () => {
			const addr = srv.address();
			const port = typeof addr === 'object' && addr ? addr.port : 0;
			srv.close(() => resolve(port));
		});
	});
}

function runCli(args: string[]) {
	return execFileAsync('bun', ['run', 'src/cli/index.ts', 'vault', ...args], {
		env: { ...process.env, NODE_ENV: 'test' },
		timeout: 20_000
	});
}

async function launchBrowserWithCdp() {
	const cdpPort = await freePort();
	const browser = await chromium.launch({
		headless: true,
		args: [`--remote-debugging-port=${cdpPort}`]
	});
	closers.push(() => browser.close());
	return { browser, endpoint: `http://127.0.0.1:${cdpPort}` };
}

function assertNoSecretLeak(
	mockStore: string,
	auditDir: string,
	expectedDigest: string | undefined,
	surfaces: string[]
) {
	const stored = JSON.parse(readFileSync(mockStore, 'utf8')) as { passwordB64: string }[];
	const actual = Buffer.from(stored[0].passwordB64, 'base64').toString('utf8');
	expect(sha256(actual)).toBe(expectedDigest);
	const auditRaw = readFileSync(join(auditDir, 'password-audit.jsonl'), 'utf8');
	for (const surface of [...surfaces, auditRaw]) expect(surface).not.toContain(actual);
}

async function runSignupStep(
	page: Awaited<ReturnType<Awaited<ReturnType<typeof chromium.launch>>['newPage']>>,
	port: number,
	sharedArgs: string[]
) {
	await page.goto(`http://signup.localhost:${port}/signup`);
	await page.locator('#pwd').focus();
	const out = await runCli([
		'new-password',
		'--site',
		'signup.localhost',
		'--account',
		'nudge@example.test',
		'--fill',
		'focused',
		...sharedArgs
	]);
	const receipt = JSON.parse(out.stdout) as { handle: string };
	expect(receipt).toMatchObject({
		handle: 'vault://signup.localhost/nudge@example.test',
		status: 'stored-and-filled',
		fieldsFilled: 2,
		mock: true
	});
	expect(out.stderr).toContain('[MOCK]');
	expect(Number(await page.locator('#events').textContent())).toBeGreaterThanOrEqual(2);
	await page.locator('#submit').click();
	await page.waitForSelector('body[data-submitted="signup"]');
	return { handle: receipt.handle, out };
}

test('generates, stores, fills signup+confirm and fills login in real Chromium with zero secret leakage', async () => {
	const site = await startFixtureSite(closers);
	const { browser, endpoint } = await launchBrowserWithCdp();
	const page = await browser.newPage();
	const mockStore = join(root, 'e2e-mock-store.json');
	const auditDir = join(root, 'e2e-audit');
	const sharedArgs = [
		'--browser',
		endpoint,
		'--broker-socket',
		join(root, 'nonexistent-broker.sock'),
		'--item',
		'qdhj29',
		'--audit-dir',
		auditDir,
		'--mock',
		'--mock-store',
		mockStore
	];
	const signup = await runSignupStep(page, site.port, sharedArgs);
	expect(site.received.confirmMatched).toBe(true);

	await page.goto(`http://signup.localhost:${site.port}/login`);
	await page.locator('#pwd').focus();
	const fillOut = await runCli([
		'fill-password',
		'--handle',
		signup.handle,
		'--fill',
		'focused',
		...sharedArgs
	]);
	expect(JSON.parse(fillOut.stdout)).toMatchObject({ status: 'filled', fieldsFilled: 1 });
	await page.locator('#submit').click();
	await page.waitForSelector('body[data-submitted="login"]');
	expect(site.received.loginDigest).toBe(site.received.signupDigest);

	assertNoSecretLeak(mockStore, auditDir, site.received.signupDigest, [
		signup.out.stdout,
		signup.out.stderr,
		fillOut.stdout,
		fillOut.stderr
	]);
}, 30_000);

test('refuses to fill when a non-password input is focused in real Chromium', async () => {
	const site = await startFixtureSite(closers);
	const { browser, endpoint } = await launchBrowserWithCdp();
	const page = await browser.newPage();
	await page.goto(`http://signup.localhost:${site.port}/signup`);
	await page.locator('#email').focus();
	await expect(
		runCli([
			'new-password',
			'--site',
			'signup.localhost',
			'--account',
			'blocked@example.test',
			'--fill',
			'focused',
			'--browser',
			endpoint,
			'--audit-dir',
			join(root, 'e2e-audit-2'),
			'--mock',
			'--mock-store',
			join(root, 'e2e-mock-2.json')
		])
	).rejects.toThrow(/masked password field/u);
}, 30_000);
