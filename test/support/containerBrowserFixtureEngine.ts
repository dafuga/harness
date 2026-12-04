import { execFileSync } from 'node:child_process';
import { isAbsolute } from 'node:path';
import type { ContainerBrowserHost } from '../../src/adapters/execution-runtimes/ContainerBrowserAdapter.types';
import { browserEndpoint } from '../../src/adapters/execution-runtimes/container-browser-adapter/dockerHost';

export function fixtureBrowserSocket(): string {
	const requested = process.env.HARNESS_TEST_PRIVATE_BROWSER_SOCKET;
	const live = browserEndpoint().socket;
	if (!requested || !isAbsolute(requested))
		throw new Error('Set an isolated browser engine socket.');
	const socket = unixSocket(requested);
	if (!socket || socket === unixSocket(live)) {
		throw new Error('The private browser fixture requires a separate Unix engine socket.');
	}
	return socket;
}

function unixSocket(path: string): string | undefined {
	try {
		// Older Bun cannot resolve a macOS Unix socket through its fs bindings.
		const resolved = execFileSync('realpath', [path], {
			encoding: 'utf8',
			stdio: ['ignore', 'pipe', 'ignore']
		}).trim();
		execFileSync('/bin/test', ['-S', resolved], { stdio: 'ignore' });
		return resolved;
	} catch {
		return undefined;
	}
}

export async function confirmFixtureBrowserEngine(docker: ContainerBrowserHost): Promise<void> {
	const limits = await docker.docker(['info', '--format', '{{.NCPU}} {{.MemTotal}}']);
	const [cpus, memory] = limits.split(/\s+/u).map(Number);
	if (!(cpus > 0 && cpus <= 2 && memory > 0 && memory <= 4 * 1024 ** 3)) {
		throw new Error('The private browser fixture engine must be capped at two CPUs and four GiB.');
	}
	const active = await docker.docker(['ps', '--format', '{{.Names}}']);
	if (active) throw new Error('The private browser fixture engine is already in use.');
}
