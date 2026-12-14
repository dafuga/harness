import { execFile } from 'node:child_process';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { createConnection } from 'node:net';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { expect, test } from 'vitest';
import { withTempDir } from '../../support/temporary';

const exec = promisify(execFile);
const ROOT = process.cwd();
const KEY_SCRIPT = join(ROOT, 'deploy', 'mythos', 'anthropic-console-key.mjs');
const PAC_MOD = join(ROOT, 'deploy', 'mythos', 'chrome-pac.mjs');
const REAUTH_MOD = join(ROOT, 'deploy', 'mythos', 'google-phone-reauth.mjs');

const CONSOLE_HTML = `<!doctype html><html><body>
<button>Create Key</button>
<table><tr data-key-id="key_prev_1"><td>old</td><td><button>Revoke</button></td></tr></table>
<div id="dlg" role="dialog" style="display:none">
  <input type="text" aria-label="Name" />
  <button id="sub">Create</button>
  <code id="sec" style="display:none"></code>
</div>
<script>
document.querySelector('button').onclick = () => document.getElementById('dlg').style.display = 'block';
document.getElementById('sub').onclick = async () => {
  await fetch('/api/organizations/api_keys', { method: 'POST', body: '{}' });
  const c = document.getElementById('sec');
  c.textContent = 'sk-ant-api03-synthetic00000000000000000000000';
  c.style.display = 'block';
};
document.querySelector('[data-key-id] button').onclick = async () => {
  const dlg = document.getElementById('dlg');
  dlg.innerHTML = '<button id="conf">Confirm Revoke</button>';
  dlg.style.display = 'block';
  document.getElementById('conf').onclick = () => { window.__revoked = 'key_prev_1'; dlg.style.display = 'none'; };
};
</script></body></html>`;

async function startProxyAndMock(countryRef: { code: string }) {
	const mock = createServer((req: IncomingMessage, res: ServerResponse) => {
		if (req.url === '/api/organizations/api_keys' && req.method === 'POST') {
			res.writeHead(200, { 'Content-Type': 'application/json' });
			res.end(JSON.stringify({ id: 'key_synth_9' }));
			return;
		}
		res.writeHead(200, { 'Content-Type': 'text/html' });
		res.end(CONSOLE_HTML);
	});
	await new Promise<void>((r) => mock.listen(0, '127.0.0.1', r));
	const mockPort = (mock.address() as { port: number }).port;

	const proxy = createServer((req, res) => {
		if (req.url?.includes('/country')) {
			res.writeHead(200, { 'Content-Type': 'text/plain' });
			res.end(countryRef.code);
			return;
		}
		const target = new URL(req.url!);
		const up = createConnection(Number(target.port || mockPort), target.hostname);
		up.on('connect', () => {
			up.write(
				`${req.method} ${target.pathname} HTTP/1.1\r\nHost: ${target.host}\r\nConnection: close\r\n\r\n`
			);
		});
		up.pipe(res.socket!);
	});
	proxy.on('connect', (req, sock) => {
		const [h, p] = req.url!.split(':');
		const up = createConnection(Number(p), h, () => {
			sock.write('HTTP/1.1 200 Connection Established\r\n\r\n');
			up.pipe(sock);
			sock.pipe(up);
		});
		up.on('error', () => sock.destroy());
	});
	await new Promise<void>((r) => proxy.listen(0, '127.0.0.1', r));
	const proxyPort = (proxy.address() as { port: number }).port;
	return {
		proxyUrl: `http://127.0.0.1:${proxyPort}`,
		keysUrl: `http://127.0.0.1:${mockPort}/settings/keys`,
		countryUrl: `http://127.0.0.1:${mockPort}/country`,
		close: () =>
			Promise.all([new Promise((r) => mock.close(r)), new Promise((r) => proxy.close(r))])
	};
}

test('chrome-pac validates fail-closed PAC URL and proxy flags', async () => {
	const pac = await import(PAC_MOD);
	const pacUrl = pac.buildMythosPacUrl('http://127.0.0.1:18888');
	expect(pacUrl).toMatch(/^data:application\/x-ns-proxy-autoconfig;base64,/);
	expect(
		pac.chromeCommandRoutesProxy(`/bin/chrome --proxy-pac-url=${pacUrl}`, 'http://127.0.0.1:18888')
	).toBe(true);
	expect(pac.chromeCommandRoutesProxy('/bin/chrome --no-first-run', 'http://127.0.0.1:18888')).toBe(
		false
	);
});

test('completePhoneTapReauth signs in via Google phone tap and rejects password prompts', async () => {
	const { chromium } = await import('playwright');
	const { completePhoneTapReauth } = await import(REAUTH_MOD);
	const browser = await chromium.launch({ headless: true });
	try {
		const page = await browser.newPage();
		await page.route('https://platform.claude.com/**', (r) =>
			r.fulfill({
				contentType: 'text/html',
				body: r.request().url().includes('/login')
					? '<button onclick="location=\'https://accounts.google.com/o/oauth2/accountchooser\'">Continue with Google</button>'
					: '<h1>Keys</h1>'
			})
		);
		await page.route('https://accounts.google.com/**', (r) => {
			const path = new URL(r.request().url()).pathname;
			if (path.includes('accountchooser')) {
				return r.fulfill({
					contentType: 'text/html',
					body: '<button data-identifier="danielfugere28@gmail.com" onclick="location=\'https://accounts.google.com/signin/v2/challenge/pk\'">Daniel</button>'
				});
			}
			if (path.includes('/pk')) {
				return r.fulfill({
					contentType: 'text/html',
					body: '<button onclick="location=\'https://accounts.google.com/signin/v2/challenge/dp\'">Try another way</button>'
				});
			}
			const body =
				'<p>Check your phone and Tap Yes</p><script>setTimeout(() => { location = "https://platform.claude.com/settings/keys"; }, 250);</script>';
			return r.fulfill({ contentType: 'text/html', body });
		});
		await page.goto('https://platform.claude.com/login');
		await expect(
			completePhoneTapReauth(page, {
				keysUrl: 'https://platform.claude.com/settings/keys',
				email: 'danielfugere28@gmail.com'
			})
		).resolves.toBe(true);

		await page.route('https://accounts.google.com/signin/v2/challenge/pwd', (r) =>
			r.fulfill({ contentType: 'text/html', body: '<input type="password" />' })
		);
		await page.goto('https://accounts.google.com/signin/v2/challenge/pwd');
		await expect(
			completePhoneTapReauth(page, { keysUrl: 'https://platform.claude.com/settings/keys' })
		).rejects.toThrow(/non-phone-tap/);
	} finally {
		await browser.close();
	}
}, 20_000);

test('anthropic-console-key verifies CA proxy, CDP proxy flag, UI create/revoke, and tab isolation', async () => {
	const { chromium } = await import('playwright');
	const country = { code: 'CA' };
	const srv = await startProxyAndMock(country);
	await withTempDir('mythos-cdp-', async (dir) => {
		const probe = createServer((_, r) => r.end());
		await new Promise<void>((r) => probe.listen(0, '127.0.0.1', r));
		const cdpPort = (probe.address() as { port: number }).port;
		probe.close();
		const browser = await chromium.launchPersistentContext(dir, {
			headless: true,
			args: [`--remote-debugging-port=${cdpPort}`, `--proxy-server=${srv.proxyUrl}`]
		});
		const keepPage = await browser.newPage();
		try {
			const cdpUrl = `http://127.0.0.1:${cdpPort}`;
			const baseArgs = [
				KEY_SCRIPT,
				'--cdp-url',
				cdpUrl,
				'--proxy',
				srv.proxyUrl,
				'--keys-url',
				srv.keysUrl,
				'--country-url',
				srv.countryUrl
			];
			const created = await exec('node', [...baseArgs, '--mode', 'create'], { timeout: 20_000 });
			expect(JSON.parse(created.stdout)).toMatchObject({ status: 'created', keyId: 'key_synth_9' });
			expect(keepPage.isClosed()).toBe(false);

			const revoked = await exec(
				'node',
				[...baseArgs, '--mode', 'revoke', '--revoke-id', 'key_prev_1'],
				{ timeout: 20_000 }
			);
			expect(JSON.parse(revoked.stdout)).toEqual({
				status: 'revoked',
				keyId: 'key_prev_1',
				via: 'ui'
			});

			country.code = 'PT';
			await expect(
				exec('node', [...baseArgs, '--mode', 'check'], { timeout: 10_000 })
			).rejects.toThrow(/expected CA/);
		} finally {
			await browser.close();
			await srv.close();
		}
	});
}, 30_000);
