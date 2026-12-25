import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { expect, test, vi } from 'vitest';
import { LightBrowserViewAdapter } from '../src/adapters/execution-runtimes/LightBrowserViewAdapter';
import { LineChannel } from '../src/adapters/execution-runtimes/light-browser-view-adapter/LineChannel';
import { streamFixture } from './support/privateBrowserStream';
import { waitForChrome } from './support/protectedChromeRecovery';
import { protectedContainer } from './support/protectedContainer';
import { withTempDir } from './support/temporary';

const socket = process.env.HARNESS_TEST_PROTECTED_CHROME_SOCKET ?? '';
const shop = 'http://127.0.0.1:18766';
const secure = 'https://127.0.0.1:18766';
const password = { type: 'text', text: 'synthetic-password' };
const check = '/opt/browser/protected-chrome-health.py';

type Box = Awaited<ReturnType<typeof protectedContainer>>;

/** The site runs inside the container, which has no network. */
async function shopIn({ docker, name }: Box) {
	const file = resolve(import.meta.dirname, 'support/protectedLightSession.py');
	const script = await readFile(file, 'utf8');
	const run = (flags: string[], mode: string) =>
		docker(['exec', ...flags, name, 'python3', '-c', script, mode], 10_000);
	await run(['-d'], 'serve');
	const seen = async () => JSON.parse(await run([], 'seen')) as string[];
	await vi.waitFor(seen, 10_000);
	return seen;
}

async function ask({ container }: Box, question: object) {
	const channel = new LineChannel(container.view());
	return channel.ask(question, 30_000).finally(() => channel.close());
}

const memory = ({ docker, name }: Box) =>
	docker(['stats', '--no-stream', '--format', '{{.MemUsage}}', name]);
const programs = async ({ docker, name }: Box) => docker(['top', name, '-eo', 'pid,args']);

/** A person takes control through the stream, types on the page and hands back. Then the pictures are timed. */
async function byHand(
	box: Box,
	use: { width: number; events: object[]; done: () => Promise<void> }
) {
	const view = new LightBrowserViewAdapter({ connect: () => box.container.view() });
	try {
		const { gate, stream, viewer } = await streamFixture({ view });
		const phone = viewer();
		const look = (after = 0) => phone.call('browserFrame', { after });
		const wide = (width: number) =>
			vi.waitFor(async () => expect((await look()).frame?.width).toBe(width), 20_000);
		const { lease } = await phone.take();
		await wide(use.width);
		const { page } = (await look()).frame;
		const typed = { lease: lease.id, page, sequence: 1, events: use.events };
		expect(await phone.call('browserInput', typed)).toEqual({ accepted: true });
		await vi.waitFor(use.done, 10_000);
		// What was meant for the page before never reaches the new one.
		await vi.waitFor(async () => expect((await look()).frame?.page).not.toBe(page), 10_000);
		const late = await phone.call('browserInput', { ...typed, sequence: 2 });
		expect(late).toMatchObject({ accepted: false });
		await phone.call('browserControl', { action: 'handBack', lease: lease.id });
		expect(gate.status()).toBe('ready');
		await wide(1280);
		const started = Date.now();
		for (let count = 0, after = 0; count < 30; count++)
			after = (await look(after)).frame?.sequence ?? after;
		await stream.close();
		return (Date.now() - started) / 30;
	} finally {
		view.close();
	}
}

const signIn = (box: Box, seen: () => Promise<string[]>) =>
	byHand(box, {
		width: 390,
		events: [{ type: 'tap', x: 0.5, y: 0.2 }, password, { type: 'key', key: 'Enter' }],
		done: async () => expect(await seen()).toContain('home signed in')
	});

/** Full Chrome's window is never narrower than 500, so the page keeps the phone's shape but is larger. */
const writeNote = (box: Box, seen: () => Promise<string[]>) =>
	byHand(box, {
		width: 500,
		events: [
			{ type: 'tap', x: 0.5, y: 0.7 },
			{ type: 'text', text: 'Synthetic-note' },
			{ type: 'key', key: 'Enter' }
		],
		done: async () => expect(await seen()).toContain('note=Synthetic-note')
	});

test.skipIf(!socket)(
	'MOCK shop: the real container opens the light browser, a person signs in, and full Chrome continues',
	{ timeout: 240_000 },
	async () => {
		await withTempDir('protected-light-', async (config) => {
			const profile = 'chrome-test-' + randomBytes(6).toString('hex');
			const box = await protectedContainer(socket, config, {
				profile,
				reopen: true,
				// As long as the real driver allows: without a network the check takes a while to give up.
				reviewedRead: () => box.docker(['exec', box.name, 'python3', check], 45_000)
			});
			const { broker, container, docker, inside, lock, name, open } = box;
			const measured: Record<string, unknown> = {};
			try {
				expect(await open()).toEqual({ status: 'completed' });
				await vi.waitFor(() => inside('grep', '-qx', 'light', '/tmp/protected/open'), 30_000);
				expect(await docker(['port', name])).toBe('');
				expect(await programs(box)).not.toMatch(/Xvnc|dbus-daemon|--remote-debugging-port/u);
				const seen = await shopIn(box);
				expect(await ask(box, { ask: 'open', url: `${shop}/home` })).toEqual({ ok: null });
				measured.pictureMs = await signIn(box, seen);
				measured.lightMemory = await memory(box);
				// No network: the account page cannot load, which must never read as signed in.
				expect(await broker.agent('/read')).toEqual([200, { result: 'unknown' }]);
				const started = Date.now();
				expect(await container.reopen(new AbortController().signal)).toBe('full');
				measured.switchMs = Date.now() - started;
				expect(await waitForChrome(inside)).toBe('RFB 003.008');
				await vi.waitFor(async () => expect((await seen()).at(-1)).toBe('home signed in'), 15_000);
				expect((await seen()).filter((entry) => entry === 'home signed in')).toHaveLength(2);
				expect(await programs(box)).not.toMatch(/--remote-debugging|--headless|light-browser/u);
				measured.fullMemory = await memory(box);
				measured.fullPictureMs = await writeNote(box, seen);
				measured.fullWatchedMemory = await memory(box);
				expect(await lock()).toMatchObject({ saved: true });
				expect(await open()).toEqual({ status: 'completed' });
				await vi.waitFor(() => inside('grep', '-qx', 'light', '/tmp/protected/open'), 30_000);
				const again = await shopIn(box);
				await ask(box, { ask: 'open', url: `${shop}/home` });
				await vi.waitFor(async () => expect(await again()).toEqual(['home signed in']), 10_000);
				// The shop has no certificate, so this page fails to load. It is still the page that is open.
				await ask(box, { ask: 'open', url: `${secure}/orders?card=synthetic#part` });
				expect(await lock()).toMatchObject({ saved: true });
				expect(await open()).toEqual({ status: 'completed' });
				await vi.waitFor(() => inside('grep', '-qx', 'light', '/tmp/protected/open'), 30_000);
				expect(await programs(box)).toContain(`${secure}/orders `);
				expect(await programs(box)).not.toContain('synthetic#part');
				expect(await docker(['logs', name])).not.toContain('orders');
				expect(await lock()).toMatchObject({ saved: true });
			} finally {
				process.stdout.write(`MEASURED ${JSON.stringify(measured)}\n`);
				await broker.close();
				await docker(['rm', '-f', name]).catch(() => '');
				await docker(['volume', 'rm', `${name}-profile`]).catch(() => '');
			}
		});
	}
);

test.skipIf(!socket)(
	'MOCK shop: the page open in full Chrome opens again in the light browser',
	{ timeout: 120_000 },
	async () => {
		await withTempDir('protected-full-', async (config) => {
			const box = await protectedContainer(socket, config, { browser: 'full', reopen: true });
			const { broker, container, docker, inside, lock, name, open } = box;
			try {
				expect(await open()).toEqual({ status: 'completed' });
				expect(await waitForChrome(inside)).toBe('RFB 003.008');
				const seen = await shopIn(box);
				const profile = '--user-data-dir=/tmp/protected/home/google-chrome';
				await inside('google-chrome-stable', profile, `${shop}/home?from=full`);
				const address = async () => (await ask(box, { ask: 'status' })) as { ok?: object };
				const shown = { address: '127.0.0.1:18766/home' };
				await vi.waitFor(async () => expect((await address()).ok).toMatchObject(shown), 20_000);
				const before = (await seen()).length;
				expect(await container.reopen(new AbortController().signal)).toBe('light');
				await vi.waitFor(async () => expect((await seen()).length).toBe(before + 1), 15_000);
				expect((await address()).ok).toMatchObject(shown);
				expect(await lock()).toMatchObject({ saved: true });
			} finally {
				await broker.close();
				await docker(['rm', '-f', name]).catch(() => '');
				await docker(['volume', 'rm', `${name}-profile`]).catch(() => '');
			}
		});
	}
);
