import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { E2eDockerEndpoint } from './e2eRunner.types';

/** Resolve the Docker/Colima socket and isolated DOCKER_CONFIG directory for the current host. */
export function resolveE2eDockerEndpoint(
	platform: string = process.platform,
	home: string = homedir(),
	env: Record<string, string | undefined> = process.env
): E2eDockerEndpoint {
	const configDir = env.HARNESS_E2E_DOCKER_CONFIG ?? join(home, '.harness', 'e2e-runner', 'docker');
	if (env.HARNESS_E2E_DOCKER_SOCKET) {
		return {
			socket: env.HARNESS_E2E_DOCKER_SOCKET,
			configDir,
			engine: platform === 'darwin' ? 'colima' : 'docker'
		};
	}
	if (platform === 'darwin') {
		const dedicated = join(home, '.colima', 'harness-e2e', 'docker.sock');
		const shared = join(home, '.colima', 'harness-browser', 'docker.sock');
		return {
			socket: existsSync(dedicated) ? dedicated : shared,
			configDir,
			engine: 'colima'
		};
	}
	return {
		socket: '/var/run/docker.sock',
		configDir,
		engine: 'docker'
	};
}

/** Create an isolated DOCKER_CONFIG that avoids broken Desktop credential helpers. */
export function ensureIsolatedDockerConfig(configDir: string, home: string = homedir()): void {
	const file = join(configDir, 'config.json');
	if (existsSync(file)) return;
	mkdirSync(configDir, { recursive: true, mode: 0o700 });
	const plugins = join(home, '.docker', 'cli-plugins');
	writeFileSync(file, `${JSON.stringify({ cliPluginsExtraDirs: [plugins] })}\n`, { mode: 0o600 });
}
