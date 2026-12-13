import { test, vi } from 'vitest';
import { expect } from '../../verificationExpect';
import { ManagedProviderDockerAdapter } from '../../../src/adapters/agents-providers/ManagedProviderDockerAdapter';
import { dockerTaskImage } from '../../../src/adapters/agents-providers/module-task-runner-adapter/taskProcess';
import { observedTaskOperation } from '../../support/taskProfiles';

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

test('MOCK managed machines isolate overlapping attempts and discard late results', async () => {
	const live = vi
		.spyOn(ManagedProviderDockerAdapter.prototype, 'run')
		.mockRejectedValue(new Error('live'));
	try {
		const machine = ManagedProviderDockerAdapter.mock('codex');
		const second = ManagedProviderDockerAdapter.mock('claude');
		const controller = new AbortController();
		const first = machine.run('same-task', controller.signal);
		const retry = machine.run('same-task', new AbortController().signal);
		const sibling = second.run('same-task', new AbortController().signal);
		const [a, b] = machine.active();
		const [c] = second.active();
		expect(a).toMatchObject({ mode: 'MOCK', provider: 'codex', task: 'same-task' });
		expect(c.provider).toBe('claude');
		for (const key of ['owner', 'worktree', 'container'] as const) {
			expect(new Set([a[key], b[key], c[key]]).size).toBe(3);
		}
		expect(second.finish(a.owner, 'foreign')).toBe(false);
		controller.abort(new Error('cancelled'));
		await expect(first).rejects.toThrow('cancelled');
		expect(machine.active()).toEqual([b]);
		expect(machine.finish(a.owner, 'late')).toBe(false);
		expect(machine.finish(b.owner, 'ok')).toBe(true);
		await expect(retry).resolves.toBe('ok');
		expect(machine.active()).toEqual([]);
		expect(second.active()).toEqual([c]);
		expect(second.finish(c.owner, new Error('provider failed'))).toBe(true);
		await expect(sibling).rejects.toThrow('provider failed');
		expect(second.active()).toEqual([]);
		expect(live).not.toHaveBeenCalled();
	} finally {
		live.mockRestore();
	}
});

test('MOCK refuses pre-cancelled work and production use', async () => {
	const machine = ManagedProviderDockerAdapter.mock('claude');
	await expect(machine.run('cancelled', AbortSignal.abort(new Error('before')))).rejects.toThrow(
		'before'
	);
	expect(machine.active()).toEqual([]);
	vi.stubEnv('NODE_ENV', 'production');
	try {
		expect(() => ManagedProviderDockerAdapter.mock('claude')).toThrow('MOCK');
		await expect(machine.run('blocked', new AbortController().signal)).rejects.toThrow('MOCK');
		expect(machine.active()).toEqual([]);
	} finally {
		vi.unstubAllEnvs();
	}
});
