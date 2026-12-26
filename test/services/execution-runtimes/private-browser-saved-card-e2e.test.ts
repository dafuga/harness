import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:https';
import { createConnection } from 'node:net';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, test, vi } from 'vitest';
import { LightBrowserViewAdapter } from '../../../src/adapters/execution-runtimes/LightBrowserViewAdapter';
import { VaultDeviceRepository } from '../../../src/repositories/accounts-access/VaultDeviceRepository';
import { PrivateBrowserGateService } from '../../../src/services/execution-runtimes/PrivateBrowserGateService';
import { PrivateBrowserPhoneService } from '../../../src/services/execution-runtimes/PrivateBrowserPhoneService';
import { savedCardRecipeDigest } from '../../../src/utils/execution-runtimes/savedCardFormGuard';
import { FakePhone } from '../../support/credential-vault/phone';
import { releasedHold } from '../../support/releasedHold';

const brokerOrigin = 'https://vault.fixture.test';
const submitPath = '/v1/private-browser/submit';
const syntheticCard = JSON.stringify(['4111111111111881', '12', '2029', '737']);
const lightBrowserScript = resolve('deploy/container-browser/light-browser.py');

const CHECKOUT_HTML = `<!doctype html><html><head><title>Synthetic Shop</title></head><body>
<form action="/checkout/pay" method="post">
  <input name="cc-number" autocomplete="cc-number" value="stale-num">
  <input name="cc-exp-month" autocomplete="cc-exp-month" value="01">
  <input name="cc-exp-year" autocomplete="cc-exp-year" value="2028">
  <input name="cc-csc" autocomplete="cc-csc" value="000">
</form></body></html>`;

function findChrome(): string | undefined {
	const caches = [
		join(homedir(), 'Library/Caches/ms-playwright'),
		join(homedir(), '.cache/ms-playwright')
	];
	const pwBins: string[] = [];
	for (const pwCache of caches) {
		if (!existsSync(pwCache)) continue;
		for (const entry of readdirSync(pwCache).filter((n) => n.startsWith('chromium-')).sort().reverse()) {
			pwBins.push(
				join(pwCache, entry, 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'),
				join(pwCache, entry, 'chrome-mac/Chromium.app/Contents/MacOS/Chromium'),
				join(pwCache, entry, 'chrome-linux/chrome')
			);
		}
	}
	return [process.env.LIGHT_BROWSER, ...pwBins].find((p): p is string => Boolean(p && existsSync(p)));
}

async function waitForSocket(sock: string, timeoutMs = 15_000): Promise<void> {
	const deadline = Date.now() + timeoutMs;
	while (Date.now() < deadline) {
		if (existsSync(sock)) return;
		await new Promise((r) => setTimeout(r, 150));
	}
	throw new Error('Timed out waiting for light-browser socket');
}

async function startSyntheticShop(dir: string): Promise<{ server: Server; origin: string }> {
	const keyPath = join(dir, 'key.pem');
	const certPath = join(dir, 'cert.pem');
	execFileSync('openssl', [
		'req', '-x509', '-newkey', 'rsa:2048', '-keyout', keyPath, '-out', certPath,
		'-days', '1', '-nodes', '-subj', '/CN=127.0.0.1'
	], { stdio: 'ignore' });
	const server = createServer({ key: readFileSync(keyPath), cert: readFileSync(certPath) }, (_req, res) => {
		res.writeHead(200, { 'Content-Type': 'text/html' });
		res.end(CHECKOUT_HTML);
	});
	await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
	const { port } = server.address() as { port: number };
	return { server, origin: `https://127.0.0.1:${port}` };
}

async function stopBrowser(child: ChildProcess): Promise<void> {
	child.kill('SIGTERM');
	await new Promise<void>((r) => {
		child.once('exit', () => r());
		setTimeout(() => {
			child.kill('SIGKILL');
			r();
		}, 3_000);
	});
}

async function verifyCheckoutFill(adapter: LightBrowserViewAdapter, executor: string, origin: string) {
	const clock = { now: 1_800_000_000_000 };
	const phone = new FakePhone();
	const devices = new VaultDeviceRepository(
		[{ id: phone.deviceId, signingKey: phone.signingKey, decisionKey: phone.decisionKey, role: 'approver' }],
		brokerOrigin,
		phone.seal,
		() => clock.now
	);
	const gate = new PrivateBrowserGateService(
		{ revokeInput: vi.fn(async () => undefined), disposeForm: vi.fn(async () => undefined), verifyResult: vi.fn(async () => true) },
		releasedHold()
	);
	await gate.recover();
	const req = await gate.request(phone.deviceId);
	const submitField = vi.fn(async () => undefined);
	const guard = adapter.cardFormGuard();
	const service = new PrivateBrowserPhoneService({
		signOffer: () => 'sig',
		gate,
		devices,
		cardFormGuard: guard,
		submitField,
		now: () => clock.now
	});
	let snap = await guard.readSnapshot();
	for (let i = 0; i < 20 && snap.fields.length < 4; i++) {
		await new Promise((r) => setTimeout(r, 200));
		snap = await guard.readSnapshot();
	}
	expect(snap.fields).toHaveLength(4);
	const offered = await service.offerCard(req!.requestId, phone.deviceId, {
		executor,
		tabId: '11111111-1111-4111-8111-111111111111'
	});
	expect(offered?.origin).toBe(origin);
	expect(offered?.path).toBe('/checkout/pay');
	expect(offered?.recipeDigest).toBe(savedCardRecipeDigest(executor, origin, '/checkout/pay'));
	const { runnerPublicKey, ...scope } = offered!;
	const sealed = phone.seal.seal(runnerPublicKey, offered!.requestId, Buffer.from(syntheticCard));
	const { nonce } = devices.issue(phone.deviceId);
	const proof = phone.proveDecision(brokerOrigin, submitPath, nonce, { ...scope, sealed });
	expect(await service.submit(proof)).toBe('completed');
	expect(submitField).toHaveBeenCalledTimes(1);
	await expect(guard.clearFields!()).resolves.toBeUndefined();
}

function pyServerScript(sockPath: string): string {
	return `
import importlib.util, sys, threading
from pathlib import Path
sys.path.insert(0, str(Path(${JSON.stringify(lightBrowserScript)}).parent))
spec = importlib.util.spec_from_file_location('lb', ${JSON.stringify(lightBrowserScript)})
lb = importlib.util.module_from_spec(spec); spec.loader.exec_module(lb)
class FakePipe:
    def call(self, method, params=None, session=None, timeout=8):
        if method == 'Page.createIsolatedWorld': return {'executionContextId': 7}
        if 'setVal.call' in params['expression']: return {'result': {'value': True}}
        return {'result': {'value': [
            {'role': 'card-number', 'name': 'cc-number', 'inIframe': False, 'frameOrigin': 'https://shop.example.test'},
            {'role': 'expiry-month', 'name': 'cc-exp-month', 'inIframe': False, 'frameOrigin': 'https://shop.example.test'},
            {'role': 'expiry-year', 'name': 'cc-exp-year', 'inIframe': False, 'frameOrigin': 'https://shop.example.test'},
            {'role': 'security-code', 'name': 'cc-csc', 'inIframe': False, 'frameOrigin': 'https://shop.example.test'},
        ]}}
b = object.__new__(lb.Browser)
b.changed, b.pages, b.failed, b.page, b.pipe = threading.Condition(), {'t1': 's1'}, set(), 'tok-real-py-1', FakePipe()
b.address = {'t1': 'https://shop.example.test/checkout/pay?step=2#card'}
srv = lb.Server(${JSON.stringify(sockPath)}, lb.Request)
srv.browser = b
srv.serve_forever()`;
}

const chromeBin = findChrome();

test('light-browser.py ask_card_form and ask_clear_card_fields answer over browser_view_server socket', async () => {
	const dir = mkdtempSync(join('/tmp', 'lb-proto-'));
	const sockPath = join(dir, 'view.sock');
	const child = spawn('python3', ['-B', '-c', pyServerScript(sockPath)], {
		stdio: 'ignore',
		env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' }
	});
	const adapter = new LightBrowserViewAdapter({ connect: () => createConnection(sockPath) });
	try {
		await waitForSocket(sockPath);
		await verifyCheckoutFill(adapter, 'exec-real-py', 'https://shop.example.test');
	} finally {
		adapter.close();
		await stopBrowser(child);
		rmSync(dir, { recursive: true, force: true });
	}
});

test.skipIf(!chromeBin || !existsSync(lightBrowserScript))(
	'real light-browser.py answers card_form and clear_card_fields on /checkout/pay end-to-end',
	async () => {
		const dir = mkdtempSync(join('/tmp', 'lb-card-'));
		const { server, origin } = await startSyntheticShop(dir);
		const sockPath = join(dir, 'view.sock');
		const child = spawn('python3', [
			'-B',
			lightBrowserScript, sockPath, `${origin}/checkout/pay?step=2#card`, chromeBin!,
			'--headless=new', '--no-first-run', '--no-default-browser-check', '--ignore-certificate-errors',
			...(process.platform === 'linux' ? ['--no-sandbox', '--disable-dev-shm-usage'] : []),
			`--user-data-dir=${join(dir, 'profile')}`
		], { stdio: 'ignore', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } });
		const adapter = new LightBrowserViewAdapter({ connect: () => createConnection(sockPath) });
		try {
			await waitForSocket(sockPath);
			await verifyCheckoutFill(adapter, 'exec-real-1', origin);
		} finally {
			adapter.close();
			await stopBrowser(child);
			server.close();
			rmSync(dir, { recursive: true, force: true });
		}
	},
	30_000
);
