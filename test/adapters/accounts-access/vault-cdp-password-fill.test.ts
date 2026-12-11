import { createServer, type Server, type ServerResponse } from 'node:http';
import { afterEach, expect, test } from 'vitest';
import { WebSocketServer } from 'ws';
import { VaultCdpPasswordFillAdapter } from '../../../src/adapters/accounts-access/VaultCdpPasswordFillAdapter';
import { resolveCdpPageTarget } from '../../../src/adapters/accounts-access/vault-cdp-password-fill-adapter/cdpClient';

const closers: (() => Promise<void>)[] = [];
afterEach(async () => {
	await Promise.all(closers.splice(0).map((close) => close()));
});

interface MockCdpOptions {
	tabUrl: string;
	domHostname: string;
	debuggerUrl?: string;
	redirectDiscovery?: boolean;
	domOk?: boolean;
	domReason?: string;
	fieldCount?: number;
}

function evalReply(expr: string, options: MockCdpOptions) {
	const simpleTrue =
		expr.includes('document.activeElement === el') ||
		expr.includes('el.value.length !==') ||
		expr.includes('delete window.__harnessVaultFillTargets');
	if (simpleTrue) return true;
	const count = options.fieldCount ?? 2;
	return {
		ok: options.domOk ?? true,
		reason: options.domReason ?? 'ok',
		hostname: options.domHostname,
		count,
		hasConfirm: count > 1
	};
}

function serveMockDiscovery(res: ServerResponse, port: number, options: MockCdpOptions) {
	res.writeHead(200, { 'Content-Type': 'application/json' }).end(
		JSON.stringify([
			{
				id: 'page-1',
				type: 'page',
				url: options.tabUrl,
				webSocketDebuggerUrl: options.debuggerUrl ?? `ws://127.0.0.1:${port}/devtools/page/page-1`
			}
		])
	);
}

async function startMockCdp(options: MockCdpOptions) {
	const evalExpressions: string[] = [];
	const insertedTexts: string[] = [];
	const server: Server = createServer((req, res) => {
		const addr = server.address();
		const port = typeof addr === 'object' && addr ? addr.port : 0;
		if (req.url === '/json/list' && options.redirectDiscovery) {
			res.writeHead(302, { Location: '/redirected-targets' }).end();
			return;
		}
		if (req.url !== '/json/list' && req.url !== '/redirected-targets') {
			res.writeHead(404).end();
			return;
		}
		serveMockDiscovery(res, port, options);
	});
	const wss = new WebSocketServer({ server });
	wss.on('connection', (ws) => {
		ws.on('message', (raw) => {
			const msg = JSON.parse(String(raw)) as {
				id: number;
				method: string;
				params?: { expression?: string; text?: string };
			};
			if (msg.method === 'Runtime.evaluate') {
				const expr = msg.params?.expression ?? '';
				evalExpressions.push(expr);
				ws.send(
					JSON.stringify({ id: msg.id, result: { result: { value: evalReply(expr, options) } } })
				);
				return;
			}
			if (msg.method === 'Input.insertText') insertedTexts.push(msg.params?.text ?? '');
			ws.send(JSON.stringify({ id: msg.id, result: {} }));
		});
	});
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
	const addr = server.address();
	const port = typeof addr === 'object' && addr ? addr.port : 0;
	closers.push(
		() =>
			new Promise((resolve) => {
				wss.close();
				server.close(() => resolve());
			})
	);
	return { endpoint: `http://127.0.0.1:${port}`, evalExpressions, insertedTexts };
}

test('preflights and fills password + confirm fields solely via Input.insertText, never JS eval', async () => {
	const cdp = await startMockCdp({
		tabUrl: 'https://x.com/i/flow/signup',
		domHostname: 'x.com',
		fieldCount: 2
	});
	const adapter = new VaultCdpPasswordFillAdapter();
	const pre = await adapter.preflight({
		browser: cdp.endpoint,
		site: 'x.com',
		fill: 'focused',
		autoConfirm: true
	});
	expect(pre).toEqual({
		targetId: 'page-1',
		hostname: 'x.com',
		fieldCount: 2,
		hasConfirmField: true
	});

	const secret = 'Canary-CDP-NeverInEval!77';
	const filled = await adapter.fill(
		{ browser: cdp.endpoint, site: 'x.com', fill: 'focused', autoConfirm: true },
		Buffer.from(secret, 'utf8')
	);
	expect(filled).toEqual({ targetId: 'page-1', hostname: 'x.com', fieldsFilled: 2 });
	expect(cdp.insertedTexts).toEqual([secret, secret]);
	expect(cdp.evalExpressions.join('\n')).not.toContain(secret);
});

test('refuses unsafe debugging endpoints, non-password fields and mismatched origins', async () => {
	const wrongHost = await startMockCdp({
		tabUrl: 'https://x.com/signup',
		domHostname: 'evil-x.com'
	});
	const adapter = new VaultCdpPasswordFillAdapter();
	await expect(
		adapter.preflight({ browser: wrongHost.endpoint, site: 'x.com', fill: 'focused' })
	).rejects.toThrow(/origin does not match/u);

	const nonPassword = await startMockCdp({
		tabUrl: 'https://x.com/signup',
		domHostname: 'x.com',
		domOk: false,
		domReason: 'focused-not-password',
		fieldCount: 0
	});
	await expect(
		adapter.preflight({ browser: nonPassword.endpoint, site: 'x.com', fill: 'focused' })
	).rejects.toThrow(/masked password field/u);

	const browser = await startMockCdp({
		tabUrl: 'https://x.com/signup',
		domHostname: 'x.com'
	});
	const unexpectedEndpoint = await startMockCdp({
		tabUrl: 'https://x.com/signup',
		domHostname: 'x.com',
		debuggerUrl: browser.endpoint.replace('http:', 'ws:') + '/devtools/page/page-1'
	});
	const redirectedDiscovery = await startMockCdp({
		tabUrl: 'https://x.com/signup',
		domHostname: 'x.com',
		redirectDiscovery: true
	});
	await expect(
		adapter.preflight({ browser: unexpectedEndpoint.endpoint, site: 'x.com', fill: 'focused' })
	).rejects.toThrow(/must match the discovery endpoint/u);
	await expect(
		adapter.preflight({ browser: redirectedDiscovery.endpoint, site: 'x.com', fill: 'focused' })
	).rejects.toThrow(/Could not list tabs/u);
	await expect(
		resolveCdpPageTarget('wss://debugger.example.test/devtools/page/page-1', 'x.com')
	).rejects.toThrow(/numeric loopback address/u);
	expect(browser.evalExpressions).toEqual([]);
});
