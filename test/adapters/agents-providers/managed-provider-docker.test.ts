import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { test, vi } from 'vitest';
import { expect } from '../../verificationExpect';
import { ManagedProviderDockerAdapter } from '../../../src/adapters/agents-providers/ManagedProviderDockerAdapter';
import { dockerDaemon } from '../../../src/adapters/agents-providers/managed-provider-docker-adapter/dockerControl';
import { dockerTaskImage } from '../../../src/adapters/agents-providers/module-task-runner-adapter/taskProcess';
import { observedTaskOperation } from '../../support/taskProfiles';
import { withTempDir } from '../../support/temporary';

const image = 'sha256:' + 'a'.repeat(64);

test('Docker command preserves argv and uses a task-owned workspace volume and bounded tmpfs', async () => {
	const args = ['-c', 'printf "%s" "$1"', 'literal', '$(touch unexpected); * "', ''];
	const command = await observedTaskOperation(
		'adapter.agents-providers-managed-provider-docker',
		'plan-offline-provider-process',
		() =>
			new ManagedProviderDockerAdapter().command(['/bin/sh', ...args], {
				cwd: '/private/tmp/a space,with "quotes"',
				image,
				owner: 'fixture-owner',
				user: '501:20'
			})
	);
	expect(command).toEqual([
		'create',
		'--interactive',
		'--init',
		'--pull=never',
		'--network=none',
		'--cap-drop=ALL',
		'--security-opt=no-new-privileges',
		'--read-only',
		'--no-healthcheck',
		'--log-driver=none',
		'--pids-limit=256',
		'--cpus=2',
		'--memory=6144m',
		'--memory-swap=6144m',
		'--user=501:20',
		'--tmpfs=/tmp:rw,nosuid,nodev,size=256m',
		'--env=HOME=/tmp',
		'--env=TMPDIR=/tmp',
		'--env=BUN_INSTALL_CACHE_DIR=/workspace/.cache/harness/bun',
		'--mount=type=volume,source=harness-task-fixture-owner,target=/workspace,volume-nocopy,"volume-subpath=a space,with ""quotes"""',
		'--workdir=/workspace',
		'--label=org.harness.managed-provider-task=fixture-owner',
		'--entrypoint=/bin/sh',
		image,
		...args
	]);
});

test('only explicit Linux uses a pinned local image, and macOS tooling requires Darwin', () => {
	expect(dockerTaskImage(undefined, 'linux', image)).toBeUndefined();
	expect(dockerTaskImage('macos', 'darwin', image)).toBeUndefined();
	expect(() => dockerTaskImage('macos', 'linux', image)).toThrow('native macOS');
	expect(dockerTaskImage('linux', 'darwin', image)).toBe(image);
	expect(dockerTaskImage('linux', 'linux', image)).toBe(image);
	expect(() => dockerTaskImage('linux', 'win32', image)).toThrow('Linux or macOS host');
	expect(() => dockerTaskImage('linux', 'darwin')).toThrow('HARNESS_TASK_DOCKER_IMAGE');
	expect(() => dockerTaskImage('linux', 'darwin', 'fixture:mutable')).toThrow('full ID');
});

test('dockerDaemon and the docker relay derive USER and LOGNAME when missing from process.env', () =>
	withTempDir('docker-account-env-', async (directory) => {
		const account = execFileSync('/usr/bin/id', ['-un'], { encoding: 'utf8' }).trim();
		const docker = join(directory, 'docker');
		const program = `#!/usr/bin/env node
const expected = ${JSON.stringify(account)};
if (process.env.USER !== expected || process.env.LOGNAME !== expected) process.exit(42);
const args = process.argv.slice(2);
if (args[0] === 'context') {
	process.stdout.write('unix:///tmp/fixture-docker.sock\\n');
	process.exit(0);
}
if (args[0] === '--host' && args[2] === 'info') {
	process.stdout.write('0123456789abcdef0123456789abcdef\\n');
	process.exit(0);
}
process.exit(1);
`;
		writeFileSync(docker, program, { mode: 0o700 });
		vi.stubEnv('PATH', `${directory}:${process.env.PATH ?? ''}`);
		vi.stubEnv('USER', '');
		vi.stubEnv('LOGNAME', '');
		try {
			const daemon = await dockerDaemon();
			expect(daemon.env.USER).toBe(account);
			expect(daemon.env.LOGNAME).toBe(account);
			const relayUrl = new URL(resolve('scripts/tracker-docker-relay/docker.mjs'), 'file://').href;
			const relayOutput = execFileSync(
				'bun',
				[
					'-e',
					`import { localDocker } from ${JSON.stringify(relayUrl)}; process.stdout.write(localDocker()('info'));`
				],
				{
					encoding: 'utf8',
					env: { PATH: `${directory}:${process.env.PATH ?? ''}`, HOME: directory }
				}
			);
			expect(relayOutput).toBe('0123456789abcdef0123456789abcdef');
		} finally {
			vi.unstubAllEnvs();
		}
	}));
