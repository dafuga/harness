import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import {
	createDockerDaemonProbeCache,
	probeDockerDaemon,
	type DockerDaemonExec
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerDockerDaemonProbe';
import { trackerTaskNeedsDockerDaemon } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerWorkerCapabilities';
import { withTempDir } from '../../support/temporary';

const proofTitle = 'Run live Harness web e2e container proof on dcnuc3';

function stubExec(behavior: (args: readonly string[]) => string) {
	const calls: Parameters<DockerDaemonExec>[0][] = [];
	const exec: DockerDaemonExec = (input) => {
		calls.push(input);
		return behavior(input.args);
	};
	return { calls, exec };
}

function dockerError(stderr: string) {
	return Object.assign(new Error('docker failed'), { stderr });
}

test('probe is read-only, runs as the worker user with the configured context, and drops secrets from env', async () => {
	const { calls, exec } = stubExec((args) =>
		args.includes('version') ? '27.0.0\n' : 'daemon-id-123\n'
	);
	const result = await probeDockerDaemon({
		context: 'default',
		user: 'harness',
		env: { PATH: '/usr/bin', HOME: '/home/harness', SECRET_TOKEN: 'never-inherited' },
		exec
	});
	expect(result).toEqual({ state: 'ok', user: 'harness', context: 'default' });
	expect(calls.map(({ args }) => args)).toEqual([
		['--context', 'default', 'version', '--format', '{{.Client.Version}}'],
		['--context', 'default', 'info', '--format', '{{.ID}}']
	]);
	for (const call of calls) {
		expect(Object.keys(call.env).sort()).toEqual(['HOME', 'PATH']);
		expect(call.args.join(' ')).not.toMatch(/\b(sudo|pull|run|build|rm|stop)\b/);
	}
});

test('probe distinguishes denied, unreachable, and a missing client without mutating the daemon', async () => {
	const denied = stubExec((args) => {
		if (args.includes('version')) return '27.0.0';
		throw dockerError('permission denied while trying to connect to the docker API');
	});
	expect((await probeDockerDaemon({ exec: denied.exec, user: 'harness' })).state).toBe('denied');

	const unreachable = stubExec((args) => {
		if (args.includes('version')) return '27.0.0';
		throw dockerError('Cannot connect to the Docker daemon at unix:///var/run/docker.sock');
	});
	expect(await probeDockerDaemon({ exec: unreachable.exec, user: 'harness' })).toMatchObject({
		state: 'unreachable',
		context: 'current'
	});

	const missing = stubExec(() => {
		throw Object.assign(new Error('spawn docker ENOENT'), { code: 'ENOENT' });
	});
	const missingResult = await probeDockerDaemon({ exec: missing.exec, user: 'harness' });
	expect(missingResult.state).toBe('client-missing');
	expect(missing.calls).toHaveLength(1);

	const invalid = stubExec(() => 'unused');
	expect((await probeDockerDaemon({ exec: invalid.exec, context: 'bad context!' })).state).toBe(
		'unreachable'
	);
	expect(invalid.calls).toHaveLength(0);
});

test('default async exec runs a fixture executable without synchronous process calls', () =>
	withTempDir('docker-probe-exec-', async (root) => {
		const fakeDocker = join(root, 'fake-docker');
		writeFileSync(
			fakeDocker,
			`#!/bin/sh
if [ "$1" = "version" ]; then
  printf '27.0.0\\n'
  exit 0
fi
if [ -n "\${SECRET_TOKEN:-}" ]; then
  printf 'secret leaked\\n' >&2
  exit 1
fi
printf 'daemon-fixture-id\\n'
`,
			{ mode: 0o700 }
		);
		const ok = await probeDockerDaemon({
			executable: fakeDocker,
			user: 'harness',
			env: { PATH: process.env.PATH, HOME: root, SECRET_TOKEN: 'never-inherited' },
			timeoutMs: 2000
		});
		expect(ok).toEqual({ state: 'ok', user: 'harness', context: 'current' });

		const missing = await probeDockerDaemon({
			executable: join(root, 'does-not-exist'),
			user: 'harness',
			timeoutMs: 2000
		});
		expect(missing.state).toBe('client-missing');
	}));

test('async probe cache fails closed until refreshed, deduplicates calls, and expires by TTL', async () => {
	let clock = 1000;
	let runs = 0;
	const ok = { state: 'ok' as const, user: 'harness', context: 'current' };
	const denied = { state: 'denied' as const, user: 'harness', context: 'current' };
	const cache = createDockerDaemonProbeCache({
		probe: async () => (++runs === 1 ? ok : denied),
		ttlMs: 60_000,
		now: () => clock
	});
	// Lazy: refresh does nothing until read marks the probe as needed.
	expect((await cache.refresh()).state).toBe('unreachable');
	expect(runs).toBe(0);
	expect(cache.read()).toMatchObject({
		state: 'unreachable',
		detail: 'Docker daemon probe pending'
	});
	const [first, second] = await Promise.all([cache.refresh(), cache.refresh()]);
	expect(first).toEqual(ok);
	expect(second).toEqual(ok);
	expect(runs).toBe(1);
	expect(cache.read()).toEqual(ok);
	clock += 60_000;
	expect(await cache.refresh()).toEqual(denied);
	expect(runs).toBe(2);
});

test('container-proof detection requires the docker-daemon capability; plain code does not', () => {
	expect(trackerTaskNeedsDockerDaemon({ title: proofTitle })).toBe(true);
	expect(
		trackerTaskNeedsDockerDaemon({
			brief: 'waiting on dcnuc3 docker group access for user harness to build the image'
		})
	).toBe(true);
	expect(trackerTaskNeedsDockerDaemon({ notes: 'Required-capabilities: docker-daemon' })).toBe(
		true
	);
	expect(trackerTaskNeedsDockerDaemon({ title: 'Update README' })).toBe(false);
	expect(trackerTaskNeedsDockerDaemon({ title: 'Update the docker docs page' })).toBe(false);
});
