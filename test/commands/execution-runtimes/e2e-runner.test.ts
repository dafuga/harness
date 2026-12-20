import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { loadE2eConfigFile } from '../../../packages/e2e-gate/src';
import {
	configuredSuiteCheck,
	isContainerizedLinuxCheck
} from '../../../scripts/shared-checks/e2eContainerPlan';
import {
	buildContainerRunArgs,
	focusedPlaywright
} from '../../../src/commands/execution-runtimes/e2e-runner/e2eContainerArgs';
import {
	reapE2eContainers,
	runE2eContainerSuite
} from '../../../src/commands/execution-runtimes/e2e-runner/e2eContainerRunner';
import {
	ensureIsolatedDockerConfig,
	resolveE2eDockerEndpoint
} from '../../../src/commands/execution-runtimes/e2e-runner/e2eDockerEndpoint';
import type { E2eDockerExecutor } from '../../../src/commands/execution-runtimes/e2e-runner/e2eRunner.types';

const SAMPLE_DIGEST = 'b'.repeat(64);
const SAMPLE_IMAGE = `ghcr.io/dafuga/harness-tester:1.0.0@sha256:${SAMPLE_DIGEST}`;

function makeConfigJson() {
	return {
		version: 1,
		image: SAMPLE_IMAGE,
		targets: {
			allowed: {
				local: 'http://127.0.0.1:4173',
				staging: 'https://staging.example.pages.dev'
			}
		},
		suites: {
			web: {
				runtime: 'container',
				command: ['bunx', 'playwright', 'test'],
				profile: 'bad-lte',
				target: 'local'
			},
			ios: {
				runtime: 'macos-vm',
				fallbackRuntime: 'macos-host',
				command: ['bun', 'scripts/ios.ts']
			}
		}
	};
}

test('resolveE2eDockerEndpoint selects Colima on darwin and native Docker on linux', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'harness-e2e-dockercfg-'));
	try {
		const mac = resolveE2eDockerEndpoint('darwin', dir, {});
		expect(mac.engine).toBe('colima');
		expect(mac.socket).toContain('.colima');

		const linux = resolveE2eDockerEndpoint('linux', dir, {}, 'generic');
		expect(linux.engine).toBe('docker');
		expect(linux.socket).toBe('/var/run/docker.sock');

		ensureIsolatedDockerConfig(linux.configDir, dir);
		const cfg = JSON.parse(await readFile(join(linux.configDir, 'config.json'), 'utf8')) as {
			cliPluginsExtraDirs: string[];
		};
		expect(cfg.cliPluginsExtraDirs).toEqual([join(dir, '.docker', 'cli-plugins')]);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test('buildContainerRunArgs applies hardened flags and --network=none for local target', () => {
	const args = buildContainerRunArgs({
		config: {
			version: 1,
			image: SAMPLE_IMAGE,
			browsers: ['chromium'],
			resources: { cpus: 2, memoryMiB: 4096, shmMiB: 1024, timeoutMs: 900000 },
			targets: { allowed: { local: 'http://127.0.0.1:4173' } },
			gate: { defaultProfile: 'good-lte', defaultSeed: 1, faultOrigin: true },
			suites: { web: { runtime: 'container', command: ['echo', 'ok'] } }
		},
		containerName: 'harness-e2e-test1',
		ownerLabel: 'yrbfwx',
		workspaceDir: '/tmp/ws',
		artifactsDir: '/tmp/art',
		suiteName: 'web',
		profile: 'bad-lte',
		seed: 3,
		target: 'local',
		budgetMode: 'warn'
	});
	expect(args).toContain('--cap-drop=ALL');
	expect(args).toContain('--security-opt=no-new-privileges');
	expect(args).toContain('--read-only');
	expect(args).toContain('--network=none');
	expect(args).toContain('harness.e2e.owner=yrbfwx');
	expect(args.at(-1)).toBe(SAMPLE_IMAGE);
});

test('runE2eContainerSuite pulls missing image, runs container, validates webm, and cleans up', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'harness-e2e-run-'));
	const events: string[] = [];
	const executor: E2eDockerExecutor = {
		async inspectImage() {
			events.push('inspect');
			return false;
		},
		async pullImage(img) {
			events.push(`pull:${img}`);
		},
		async runContainer() {
			events.push('run');
			return 0;
		},
		async removeContainer(name) {
			events.push(`rm:${name}`);
		},
		async listOwnedContainers() {
			return ['c1', 'c2'];
		}
	};
	try {
		await writeFile(join(dir, 'harness.tester.json'), JSON.stringify(makeConfigJson()));
		const artifactsDir = join(dir, 'artifacts');
		const result = await runE2eContainerSuite(
			{ suite: 'web', cwd: dir, artifactsDir, taskId: 'yrbfwx' },
			executor,
			async () =>
				JSON.stringify({
					format: { format_name: 'matroska,webm' },
					streams: [{ codec_type: 'video' }]
				})
		);
		expect(result.exitCode).toBe(0);
		expect(events[0]).toBe('inspect');
		expect(events[1]).toBe(`pull:${SAMPLE_IMAGE}`);
		expect(events[2]).toBe('run');
		expect(events[3]).toMatch(/^rm:harness-e2e-/);

		await expect(
			runE2eContainerSuite({ suite: 'ios', cwd: dir, artifactsDir }, executor)
		).rejects.toThrow('Mac host required');

		const reaped = await reapE2eContainers('yrbfwx', executor);
		expect(reaped).toEqual(['c1', 'c2']);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test('dcnuc3 selects local rootless Podman even with a Docker socket override', async () => {
	const { containerInvocation, localRootlessPodman } =
		await import('../../../src/commands/execution-runtimes/e2e-runner/e2eDockerEndpoint');
	const env = { HARNESS_E2E_DOCKER_SOCKET: '/other.sock' };
	const endpoint = resolveE2eDockerEndpoint('linux', '/home/harness', env, 'dcnuc3.local');
	expect(endpoint.engine).toBe('podman');
	const probe = () => ({ status: 0, stdout: 'true\n' });
	expect(localRootlessPodman(endpoint, probe, 1001)).toBe(true);
	expect(localRootlessPodman(endpoint, probe, 0)).toBe(false);
	expect(localRootlessPodman(endpoint, () => ({ status: null, stdout: null }), 1001)).toBe(false);
	expect(localRootlessPodman(endpoint, () => ({ status: 0, stdout: 'false' }), 1001)).toBe(false);
	expect(localRootlessPodman(endpoint, () => ({ status: 1, stdout: 'true' }), 1001)).toBe(false);
	const args = ['run', '--rm', '--network=none', '--cap-drop=ALL', SAMPLE_IMAGE];
	expect(containerInvocation(endpoint, args, 1001)).toEqual([
		'podman',
		'--remote=false',
		'run',
		'--userns=keep-id:uid=10001,gid=10001',
		...args.slice(1)
	]);
	expect(containerInvocation(endpoint, ['ps'], 1001)).toEqual(['podman', '--remote=false', 'ps']);
	expect(() => containerInvocation(endpoint, args, 0)).toThrow('rootless');
	const generic = resolveE2eDockerEndpoint('linux', '/home/harness', env, 'other');
	expect(containerInvocation(generic, args, 1001)).toEqual([
		'docker',
		'--host',
		'unix:///other.sock',
		...args
	]);
});

test('the frozen gate build includes every tracked workspace manifest before install', async () => {
	const { execFileSync } = await import('node:child_process');
	const root = new URL('../../../', import.meta.url);
	const manifests = execFileSync('git', ['ls-files', 'packages/*/package.json'], {
		cwd: root,
		encoding: 'utf8'
	})
		.trim()
		.split('\n')
		.filter((path) => /^packages\/[^/]+\/package\.json$/.test(path));
	expect(manifests).toContain('packages/e2e-gate/package.json');
	const dockerfile = await readFile(new URL('deploy/e2e-container/Dockerfile', root), 'utf8');
	const [context, install] = dockerfile.split('RUN bun install ');
	expect(install.split('\n')[0]).toContain('--frozen-lockfile');
	for (const path of manifests) expect(context).toContain('COPY ' + path + ' ' + path + '\n');
});

test('compatible container specs share one worker without crossing setup or isolation boundaries', async () => {
	const { nucBatches } = await import('../../../scripts/shared-checks/checkBatching');

	const config = await loadE2eConfigFile('harness.tester.json');
	const plan = (path: string) =>
		configuredSuiteCheck(config, 'packages/reports', 'bun x playwright test ' + path)!;
	const a = plan('tests/a.spec.ts'),
		b = plan('tests/b.spec.ts');
	const [batch] = nucBatches([a, b]);
	expect(batch.e2eContainer?.focus).toBe('tests/a.spec.ts tests/b.spec.ts');
	expect(isContainerizedLinuxCheck(batch)).toBe(true);
	const args = focusedPlaywright(config.suites['reports-web'].command, batch.e2eContainer!.focus!);
	expect(args?.slice(-3)).toEqual(['tests/a.spec.ts', 'tests/b.spec.ts', '--workers=1']);
	for (const name of ['crash', 'permissions', 'native', 'clean-process'])
		expect(nucBatches([a, plan(name + '.spec.ts'), b])).toHaveLength(3);
	expect(nucBatches([a, { ...b, timeoutMs: 123 }])).toHaveLength(2);
	expect(
		nucBatches([
			a,
			plan('--config src/configs/development-tooling/shellPlaywrightConfig.ts b.spec.ts')
		])
	).toHaveLength(2);
	expect(nucBatches([a, { id: 'build', command: ['bun', 'run', 'build'] }, b])).toHaveLength(3);
	expect(
		focusedPlaywright(config.suites['reports-web'].command, 'a.spec.ts --workers=8')
	).toBeUndefined();
});
