import { randomBytes } from 'node:crypto';
import { connect } from 'node:net';
import { resolve } from 'node:path';
import { expect } from 'vitest';
import { ProtectedBrowserAdapter } from '../../src/adapters/execution-runtimes/ProtectedBrowserAdapter';
import type { ProtectedBrowserConfig } from '../../src/adapters/execution-runtimes/ProtectedBrowserAdapter.types';
import type { ContainerBrowserHost } from '../../src/adapters/execution-runtimes/ContainerBrowserAdapter.types';
import { containerBrowserName } from '../../src/adapters/execution-runtimes/container-browser-adapter/containerBrowserArgs';
import { dockerHost } from '../../src/adapters/execution-runtimes/container-browser-adapter/dockerHost';
import { privateBrowserExecutorFixture } from './credential-vault/broker';
import { chromeSessionFixture } from './protectedChromeRecovery';
import { syntheticPhone } from './protectedChromeUnlock';

export interface ProtectedContainerOptions extends Pick<ProtectedBrowserConfig, 'browser'> {
	phone?: ReturnType<typeof syntheticPhone>;
	profile?: string;
	/** Asks the test phone for an approval that covers one switch. No product setting does this yet. */
	reopen?: boolean;
	reviewedRead?: () => Promise<string>;
}

function allowReopen(host: ContainerBrowserHost): ContainerBrowserHost {
	const allow = (args: readonly string[]) =>
		args[0] === 'run' ? [...args.slice(0, -1), '--env=PROFILE_REOPEN=1', args.at(-1)!] : args;
	return { stream: host.stream, docker: (args, timeoutMs) => host.docker(allow(args), timeoutMs) };
}

/** The real image, adapter and broker with a test phone. The container has no network at all. */
export async function protectedContainer(
	socket: string,
	config: string,
	options: ProtectedContainerOptions = {}
) {
	const { phone = syntheticPhone(), reviewedRead } = options;
	const profile = options.profile ?? 'chrome-test-' + randomBytes(6).toString('hex');
	const host = dockerHost({ socket, config });
	const { docker } = host;

	const name = containerBrowserName(profile);
	const container = new ProtectedBrowserAdapter(
		{
			profile,
			image: 'harness-protected-chrome:test',
			socket,
			dockerConfig: config,
			seccomp: resolve(import.meta.dirname, '../../deploy/vault/seccomp.json'),
			broker: phone.origin,
			network: 'none',
			browser: options.browser
		},
		options.reopen ? allowReopen(host) : host
	);
	const broker = await privateBrowserExecutorFixture(config, phone.device, undefined, {
		origin: phone.origin,
		phonePort: 0,
		reviewedRead: reviewedRead ?? (() => chromeSessionFixture(docker, name, 'read')),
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
	return { host, container, docker, inside, open, lock, name, broker };
}
