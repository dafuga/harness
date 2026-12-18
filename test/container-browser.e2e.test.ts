import {
	restoreEmptyVolume,
	pullFixture,
	chromeSessionFixture,
	waitForChrome,
	requireEmptyEngine
} from './support/protectedChromeRecovery';
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { connect } from 'node:net';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { expect, test } from 'vitest';
import { ProtectedBrowserAdapter } from '../src/adapters/execution-runtimes/ProtectedBrowserAdapter';
import { containerBrowserName } from '../src/adapters/execution-runtimes/container-browser-adapter/containerBrowserArgs';
import { dockerHost } from '../src/adapters/execution-runtimes/container-browser-adapter/dockerHost';
import { privateBrowserExecutorFixture } from './support/credential-vault/broker';
import { syntheticPhone } from './support/protectedChromeUnlock';
import { withTempDir } from './support/temporary';

const exec = promisify(execFile);
const live = process.env.HARNESS_TEST_CONTAINER_BROWSER === '1';

/**
 * Opt-in: needs the image from `harness container-browser setup`. It runs under Bun, as installed,
 * against a real container with its own throwaway profile.
 */
test.skipIf(!live)(
	'a real container browser is read and navigated over private Docker pipes',
	{ timeout: 180_000 },
	async () => {
		const script = resolve(import.meta.dirname, 'support/containerBrowserLive.ts');
		const child = exec('bun', [script], { timeout: 170_000 });
		const { stdout } = await child;
		if (child.child.exitCode === null) await once(child.child, 'exit');
		const { policies, ...browser } = JSON.parse(stdout.trim().split('\n').at(-1)!);
		expect(browser).toEqual({
			published: '',
			screen: 'RFB 003.008',
			webdriver: false,
			headless: false,
			posts: [{ id: '12345', author: 'fixture', text: 'Hello from a fixture', likes: 1204 }],
			tab: 'clicked',
			navigation: 'Back, Forward, Reload, Home and URL acted on the popup'
		});
		expect(policies, 'Chromium must enforce managed saving restrictions').toMatchObject([
			{ name: 'AutofillSettings', level: 'Mandatory', status: 'OK' },
			{ name: 'PasswordManagerEnabled', value: 'false', level: 'Mandatory', status: 'OK' }
		]);
		expect(JSON.parse(policies[0].value)).toEqual([
			{ url_pattern: '*', blocked_types: ['contact_info', 'payments', 'identity_docs'] }
		]);
	}
);

test.skipIf(!process.env.HARNESS_TEST_PROTECTED_CHROME_SOCKET)(
	'stock Chrome keeps a website session across container recreation without DevTools',
	{ timeout: 180_000 },
	async () => {
		await exec('python3', [
			resolve(import.meta.dirname, 'support/protectedChromeExecutor.py'),
			resolve(import.meta.dirname, '../deploy/container-browser/protected-chrome-executor.py')
		]);
		await withTempDir('protected-chrome-', async (config) => {
			const socket = process.env.HARNESS_TEST_PROTECTED_CHROME_SOCKET!;
			const { docker, inside, open, lock, name, broker } = await protectedContainer(socket, config);
			try {
				expect(await open()).toEqual({ status: 'completed' });
				expect(await docker(['port', name])).toBe('');
				expect(await inside('dpkg-query', '-W', '-f=${Package}', 'google-chrome-stable')).toBe(
					'google-chrome-stable'
				);
				expect(await waitForChrome(inside)).toBe('RFB 003.008');
				await expect(inside('socat', '-T1', 'STDIO', 'TCP:127.0.0.1:9222')).rejects.toThrow(
					/connection refused/iu
				);
				await expect(chromeSessionFixture(docker, name, 'enroll')).resolves.toBe(
					'reauth-required\nready'
				);
				expect(await lock()).toMatchObject({ saved: true });
				await restoreEmptyVolume(docker, name);
				expect((await broker.agent('/read'))[0]).toBe(409);
				expect(await open('wrong-key')).toEqual({ status: 'unavailable' });
				expect(await open('deny')).toEqual({ status: 'refused' });
				expect(await docker(['ps', '-aq', '--filter', `name=^/${name}$`])).toBe('');
				expect(await open()).toEqual({ status: 'completed' });
				expect(await waitForChrome(inside)).toBe('RFB 003.008');
				expect(await broker.agent('/read')).toEqual([200, { result: 'ready' }]);
				await inside('touch', '/tmp/protected/home/crash-marker');
				await docker(['kill', name]);
				expect((await broker.agent('/status', 'GET'))[1]).toMatchObject({
					profile: { phase: 'locked', reason: 'stopped' }
				});
				expect(await open()).toEqual({ status: 'completed' });
				await inside('test', '!', '-e', '/tmp/protected/home/crash-marker');
				expect(await waitForChrome(inside)).toBe('RFB 003.008');
				await expect(chromeSessionFixture(docker, name, 'restart')).resolves.toBe(
					'ready\nreauth-required\nunknown'
				);
				expect(await lock()).toMatchObject({ saved: true });
				await restoreEmptyVolume(docker, name);
				expect(await open()).toEqual({ status: 'completed' });
				expect(await waitForChrome(inside)).toBe('RFB 003.008');
				expect(await broker.agent('/read')).toEqual([200, { result: 'reauth-required' }]);
				expect(await lock()).toMatchObject({ saved: true });
			} finally {
				await broker.close();
				await docker(['rm', '-f', name]).catch(() => '');
				await docker(['volume', 'rm', `${name}-profile`]).catch(() => '');
			}
		});
	}
);

async function protectedContainer(
	socket: string,
	config: string,
	phone = syntheticPhone(),
	profile = 'chrome-test-' + randomBytes(6).toString('hex')
) {
	const host = dockerHost({ socket, config });
	const { docker } = host;

	const name = containerBrowserName(profile);
	const container = new ProtectedBrowserAdapter({
		profile,
		image: 'harness-protected-chrome:test',
		socket,
		dockerConfig: config,
		seccomp: resolve(import.meta.dirname, '../deploy/vault/seccomp.json'),
		broker: phone.origin,
		network: 'none'
	});
	const broker = await privateBrowserExecutorFixture(config, phone.device, undefined, {
		origin: phone.origin,
		phonePort: 0,
		reviewedRead: () => chromeSessionFixture(docker, name, 'read'),
		container
	});
	const inside = (...command: string[]) => docker(['exec', name, ...command], 5000);
	const open = async (mode = 'approve') => {
		expect((await broker.agent('/open'))[0]).toBe(202);
		await inside('test', '!', '-e', '/tmp/protected/home');
		const answer = await phone.decision(() => connect(broker.phonePort!, '127.0.0.1'), mode);
		return answer();
	};
	const lock = async () => (await broker.agent('/close'))[1];
	return { host, docker, inside, open, lock, name, broker };
}

const recoverySocket = process.env.HARNESS_TEST_RECOVERY_SOCKET;
test.skipIf(!recoverySocket)(
	'MOCK isolated Chrome restore on a fresh Linux VM',
	{ timeout: 180_000 },
	async () => {
		const socket = process.env.HARNESS_TEST_PROTECTED_CHROME_SOCKET;
		if (!socket || !recoverySocket) throw new Error('Two dedicated engine sockets required');
		await withTempDir('from-', (a) =>
			withTempDir('to-', (b) => roundTrip(socket, a, recoverySocket, b))
		);
	}
);

async function roundTrip(socket: string, a: string, second: string, b: string) {
	const profile = 'chrome-test-' + randomBytes(6).toString('hex');
	const phone = syntheticPhone();
	await requireEmptyEngine(
		dockerHost({ socket, config: a }),
		dockerHost({ socket: second, config: b }),
		containerBrowserName(profile)
	);
	const source = await protectedContainer(socket, a, phone, profile);
	try {
		const target = await protectedContainer(second, b, phone, profile);
		try {
			const volume = source.name + '-profile';
			expect(await source.open()).toEqual({ status: 'completed' });
			await waitForChrome(source.inside);
			expect(await chromeSessionFixture(source.docker, source.name, 'enroll')).toBe(
				'reauth-required\nready'
			);
			expect(await source.lock()).toMatchObject({ saved: true });
			await pullFixture(volume, source.host, target.host);
			expect((await target.broker.agent('/read'))[0]).toBe(409);
			expect(await target.open('deny')).toEqual({ status: 'refused' });
			expect(await target.open()).toEqual({ status: 'completed' });
			await waitForChrome(target.inside);
			expect(await target.broker.agent('/read')).toEqual([200, { result: 'ready' }]);
			expect(await chromeSessionFixture(target.docker, target.name, 'restart')).toBe(
				'ready\nreauth-required\nunknown'
			);
			expect(await target.lock()).toMatchObject({ saved: true });
			await source.docker(['volume', 'rm', volume]);
			await pullFixture(volume, target.host, source.host);
			expect(await source.open()).toEqual({ status: 'completed' });
			await waitForChrome(source.inside);
			expect(await source.broker.agent('/read')).toEqual([200, { result: 'reauth-required' }]);
			expect(await source.lock()).toMatchObject({ saved: true });
		} finally {
			await disposeFixture(target);
		}
	} finally {
		await disposeFixture(source);
	}
}

async function disposeFixture(host: Awaited<ReturnType<typeof protectedContainer>>) {
	const volume = host.name + '-profile';
	try {
		await host.broker.close();
	} finally {
		await host.docker(['rm', '-f', host.name]).catch(() => undefined);
		const filter = ['volume', 'ls', '--format', '{{.Name}}', '--filter', 'name=^' + volume + '$'];
		if ((await host.docker(filter)) === volume) await host.docker(['volume', 'rm', volume]);
		expect(await host.docker(filter)).toBe('');
	}
}
