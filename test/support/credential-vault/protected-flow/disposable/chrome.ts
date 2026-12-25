import { randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { ProtectedBrowserAdapter } from '../../../../../src/adapters/execution-runtimes/ProtectedBrowserAdapter';
import { dockerHost } from '../../../../../src/adapters/execution-runtimes/container-browser-adapter/dockerHost';

export function chrome(root: string) {
	const socket = join(homedir(), '.colima/harness-protected/docker.sock');
	const dockerConfig = join(root, 'docker');
	const host = dockerHost({ socket, config: dockerConfig });
	const label = 'harness-browser-google-slack';
	const name = 'pf-test-' + randomUUID();
	const volume = name + '-profile';
	// Keep the reviewed hostname signed into the offer. Never address the personal container or volume.
	const container = new ProtectedBrowserAdapter(
		{
			profile: 'google-slack',
			image: 'harness-protected-chrome:pf-4657',
			broker: 'https://pb-mac.novaylo.com',
			network: 'none',
			// The flow under test draws on a display.
			browser: 'full',
			socket,
			dockerConfig,
			seccomp: resolve('deploy/vault/seccomp.json')
		},
		{
			docker: (args, ms) =>
				host.docker(
					args.map((arg) => target(arg, label, name, volume)),
					ms
				),
			stream: (args) => host.stream(args.map((arg) => target(arg, label, name, volume)))
		}
	);
	async function running() {
		for (let i = 0; i < 40; i++) {
			const processes = await host.docker(['top', name, '-eo', 'pid,comm']);
			if (processes.split('\n').some((line) => /^\s*\d+\s+chrome\s*$/u.test(line))) return;
			await delay(250);
		}
		throw Error('Chrome did not start');
	}
	return {
		container,
		running,
		display(source: string, action: string) {
			return host.docker(
				['exec', ...(action === 'serve' ? ['-d'] : []), name, 'python3', '-c', source, action],
				9000
			);
		},
		async dispose() {
			await container.stop();
			const found = await host.docker(['volume', 'ls', '-q', '--filter', 'name=^' + volume + '$']);
			if (found === volume) await host.docker(['volume', 'rm', volume]);
		}
	};
}

function target(arg: string, label: string, name: string, volume: string) {
	if (arg === '--name=' + label) return '--name=' + name;
	if (arg === label) return name;
	if (arg === 'name=^/' + label + '$') return 'name=^/' + name + '$';
	if (arg === '--mount=type=volume,source=' + label + '-profile,target=/profile')
		return '--mount=type=volume,source=' + volume + ',target=/profile';
	if (arg.includes(label) && arg !== '--hostname=' + label)
		throw Error('Unexpected Docker argument');
	return arg;
}
