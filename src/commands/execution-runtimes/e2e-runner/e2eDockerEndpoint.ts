import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir, hostname } from 'node:os';
import { join } from 'node:path';
import type { E2eDockerEndpoint } from './e2eRunner.types';

/** Resolve the local rootless NUC engine or the host Docker/Colima socket. */
export function resolveE2eDockerEndpoint(
	platform: string = process.platform,
	home: string = homedir(),
	env: Record<string, string | undefined> = process.env,
	node = hostname()
): E2eDockerEndpoint {
	const configDir = env.HARNESS_E2E_DOCKER_CONFIG ?? join(home, '.harness', 'e2e-runner', 'docker');
	if (platform === 'linux' && /^dcnuc3(?:\.|$)/i.test(node))
		return { engine: 'podman', socket: '', configDir };
	return {
		configDir,
		engine: platform === 'darwin' ? 'colima' : 'docker',
		socket: env.HARNESS_E2E_DOCKER_SOCKET ?? defaultSocket(platform, home)
	};
}

function defaultSocket(platform: string, home: string) {
	if (platform !== 'darwin') return '/var/run/docker.sock';
	const dedicated = join(home, '.colima', 'harness-e2e', 'docker.sock');
	return existsSync(dedicated)
		? dedicated
		: join(home, '.colima', 'harness-browser', 'docker.sock');
}

/** Create an isolated DOCKER_CONFIG that avoids broken Desktop credential helpers. */
export function ensureIsolatedDockerConfig(configDir: string, home: string = homedir()): void {
	const file = join(configDir, 'config.json');
	if (existsSync(file)) return;
	mkdirSync(configDir, { recursive: true, mode: 0o700 });
	const plugins = join(home, '.docker', 'cli-plugins');
	writeFileSync(file, `${JSON.stringify({ cliPluginsExtraDirs: [plugins] })}\n`, { mode: 0o600 });
}

// Keep every operation, including inspect and cleanup, on the same local engine.
export function containerInvocation(
	endpoint: E2eDockerEndpoint,
	args: readonly string[],
	uid = process.getuid?.()
): [string, ...string[]] {
	if (endpoint.engine !== 'podman')
		return ['docker', '--host', 'unix://' + endpoint.socket, ...args];
	if (!uid) throw new Error('The NUC requires rootless Podman.');
	const command =
		args[0] === 'run' ? ['run', '--userns=keep-id:uid=10001,gid=10001', ...args.slice(1)] : args;
	return ['podman', '--remote=false', ...command];
}

export function containerEnv(endpoint: E2eDockerEndpoint): Record<string, string | undefined> {
	const env = { ...process.env };
	delete env.DOCKER_CONTEXT;
	if (endpoint.engine === 'podman') {
		delete env.CONTAINER_HOST;
		delete env.CONTAINER_CONNECTION;
		delete env.DOCKER_HOST;
		env.XDG_RUNTIME_DIR = '/run/user/' + process.getuid!();
	} else {
		ensureIsolatedDockerConfig(endpoint.configDir);
		env.DOCKER_CONFIG = endpoint.configDir;
	}
	return env;
}

export function localRootlessPodman(
	endpoint: E2eDockerEndpoint,
	probe: (endpoint: E2eDockerEndpoint) => {
		status: number | null;
		stdout: string | null;
	} = podmanInfo,
	uid = process.getuid?.()
): boolean {
	if (endpoint.engine !== 'podman' || !uid) return false;
	const result = probe(endpoint);
	return result.status === 0 && result.stdout?.trim() === 'true';
}
function podmanInfo(endpoint: E2eDockerEndpoint) {
	return spawnSync(
		'podman',
		['--remote=false', 'info', '--format', '{{.Host.Security.Rootless}}'],
		{
			env: containerEnv(endpoint),
			encoding: 'utf8',
			timeout: 5000,
			maxBuffer: 4096,
			stdio: ['ignore', 'pipe', 'ignore']
		}
	);
}
