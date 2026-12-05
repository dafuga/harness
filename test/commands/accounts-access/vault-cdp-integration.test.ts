import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { createServer as createNetServer } from 'node:net';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { chromium } from '@playwright/test';
import { afterAll, afterEach, expect, test } from 'vitest';
import { createTempDirectory } from '../../support/temporary';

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

function sha256(value: string): string {
	return createHash('sha256').update(value, 'utf8').digest('hex');
}

const SIGNUP_HTML = `<!doctype html><html><body>
<form id="signup">
  <input id="email" type="text" value="nudge@example.test" />
  <input id="pwd" type="password" autocomplete="new-password" />
  <input id="confirm" type="password" autocomplete="new-password" />
  <button id="submit" type="submit">Create</button>
</form><div id="events">0</div>
<script>
  let count = 0;
  for (const id of ['pwd', 'confirm']) {
    document.getElementById(id).addEventListener('input', () => {
      document.getElementById('events').textContent = String(++count);
    });
  }
  document.getElementById('signup').addEventListener('submit', async (e) => {
    e.preventDefault();
    await fetch('/api/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: document.getElementById('pwd').value, confirm: document.getElementById('confirm').value }) });
    document.body.dataset.submitted = 'signup';
  });
</script></body></html>`;

const LOGIN_HTML = `<!doctype html><html><body>
<form id="login"><input id="pwd" type="password" autocomplete="current-password" /><button id="submit" type="submit">Sign in</button></form>
<script>
  document.getElementById('login').addEventListener('submit', async (e) => {
    e.preventDefault();
    await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: document.getElementById('pwd').value }) });
    document.body.dataset.submitted = 'login';
  });
</script></body></html>`;

async function startFixtureSite() {
	const received: { signupDigest?: string; confirmMatched?: boolean; loginDigest?: string } = {};
	const server: Server = createServer((req, res) => {
		if (req.url === '/signup') {
			res.writeHead(200, { 'Content-Type': 'text/html' }).end(SIGNUP_HTML);
			return;
		}
		if (req.url === '/login') {
			res.writeHead(200, { 'Content-Type': 'text/html' }).end(LOGIN_HTML);
			return;
		}
		const chunks: Buffer[] = [];
		req.on('data', (c: Buffer) => chunks.push(c));
		req.on('end', () => {
			const data = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as {
				password?: string;
				confirm?: string;
			};
			if (req.url === '/api/signup') {
				received.signupDigest = sha256(data.password ?? '');
				received.confirmMatched = Boolean(data.password) && data.password === data.confirm;
			}
			if (req.url === '/api/login') received.loginDigest = sha256(data.password ?? '');
			res.writeHead(200, { 'Content-Type': 'application/json' }).end('{"ok":true}');
		});
	});
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
	const addr = server.address();
	const port = typeof addr === 'object' && addr ? addr.port : 0;
	closers.push(() => new Promise((resolve) => server.close(() => resolve())));
	return { port, received };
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
	const site = await startFixtureSite();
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
	const site = await startFixtureSite();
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
