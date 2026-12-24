import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { connect, type AddressInfo } from 'node:net';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { expect, test, vi } from 'vitest';
import { LightBrowserViewAdapter } from '../src/adapters/execution-runtimes/LightBrowserViewAdapter';
import { streamFixture } from './support/privateBrowserStream';
import { withTempDir } from './support/temporary';

// The path of the real light browser. The site is synthetic and on this computer.
const browser = process.env.LIGHT_BROWSER ?? '';

test.skipIf(!browser)(
	'the light browser answers its fixed list of requests and nothing else',
	{ timeout: 60_000 },
	async () => {
		const script = 'test/support/test_light_browser.py';
		const { stderr } = await promisify(execFile)('python3', [script]);
		expect(stderr).toMatch(/Ran 10 tests[^]*\nOK\n$/u);
	}
);

const form = `<body style="margin:0"><input type=password style="width:100vw;height:50vh"
	oninput="fetch('/typed?'+value)">`;

test.skipIf(!browser)(
	'a person takes over the real light browser through the stream, types and hands back',
	{ timeout: 60_000 },
	async () => {
		await withTempDir('light-', async (root) => {
			const seen: string[] = [];
			const site = createServer((request, response) => {
				seen.push(request.url!);
				response.setHeader('Content-Type', 'text/html').end(form);
			}).listen(0, '127.0.0.1');
			await once(site, 'listening');
			const address = `127.0.0.1:${(site.address() as AddressInfo).port}`;
			const socket = join(root, 'view.sock');
			const flags = (process.env.LIGHT_BROWSER_FLAGS ?? '').split(' ').filter(Boolean);
			const script = 'deploy/container-browser/light-browser.py';
			const start = [script, socket, `http://${address}/pay?token=synthetic`, browser];
			const driver = spawn('python3', [...start, `--user-data-dir=${root}/profile`, ...flags]);
			const view = new LightBrowserViewAdapter({ connect: () => connect(socket) });
			try {
				await vi.waitFor(() => expect(existsSync(socket)).toBe(true), 20_000);
				const { gate, stream, viewer } = await streamFixture({ view });
				const phone = viewer();
				const look = () => phone.call('browserFrame', { after: 0 });
				await vi.waitFor(async () => expect((await look()).frame).not.toBeNull(), 10_000);
				const { lease } = await phone.take();
				await vi.waitFor(async () => expect((await look()).frame.width).toBe(390), 10_000);
				const { status, frame } = await look();
				expect(status).toMatchObject({ state: 'controlling', address: `${address}/pay` });
				const events = [
					{ type: 'tap', x: 0.5, y: 0.2 },
					{ type: 'text', text: 'synthetic' }
				];
				const batch = { lease: lease.id, page: frame.page, sequence: 1, events };
				expect(await phone.call('browserInput', batch)).toEqual({ accepted: true });
				await vi.waitFor(() => expect(seen).toContain('/typed?synthetic'));
				const field = { secret: true, top: 0 };
				expect((await phone.call('browserStatus')).lease.field).toMatchObject(field);
				await phone.call('browserControl', { action: 'handBack', lease: lease.id });
				expect(gate.status()).toBe('ready');
				await vi.waitFor(async () => expect((await look()).frame.width).toBe(1280), 10_000);
				await stream.close();
			} finally {
				view.close();
				driver.kill();
				await once(driver, 'exit');
				site.close();
			}
		});
	}
);
