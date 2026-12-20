import { expect, test } from 'vitest';
import {
	cachedDockerDaemonProbe,
	probeDockerDaemon,
	type DockerDaemonExec
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerDockerDaemonProbe';
import { trackerTaskNeedsDockerDaemon } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerWorkerCapabilities';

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

	const live = await probeDockerDaemon({ timeoutMs: 1000 });
	expect(['ok', 'denied', 'unreachable', 'client-missing']).toContain(live.state);
	expect(live.user.length).toBeGreaterThan(0);
	expect(live.context).toBe('current');
});

test('cachedDockerDaemonProbe fails closed until async refresh finishes and caches within TTL', async () => {
	let clock = 1_000;
	let calls = 0;
	let resolveProbe!: (value: { state: 'ok'; user: string; context: string }) => void;
	const cached = cachedDockerDaemonProbe(
		() => {
			calls += 1;
			return new Promise((resolve) => {
				resolveProbe = resolve;
			});
		},
		60_000,
		() => clock
	);

	expect(cached.read()).toMatchObject({
		state: 'unreachable',
		detail: 'docker daemon probe pending'
	});
	expect(calls).toBe(1);
	const pending = cached.refresh();
	expect(calls).toBe(1);
	resolveProbe({ state: 'ok', user: 'harness', context: 'default' });
	await pending;
	expect(cached.read()).toEqual({ state: 'ok', user: 'harness', context: 'default' });
	clock += 10_000;
	await cached.refresh();
	expect(calls).toBe(1);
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
