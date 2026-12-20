import { execFile, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { loadE2eConfigFile, type E2eConfig } from '../../../../packages/e2e-gate/src';
import { ExpectedCliError } from '../../../core/development-tooling/errors';
import { findAndValidateVideos } from './e2eArtifactCheck';
import { buildContainerRunArgs, writeFocusedConfig } from './e2eContainerArgs';
import { ensureIsolatedDockerConfig, resolveE2eDockerEndpoint } from './e2eDockerEndpoint';
import type {
	E2eDockerEndpoint,
	E2eDockerExecutor,
	E2eRunOptions,
	E2eRunResult,
	FfprobeRunner
} from './e2eRunner.types';

const execFileAsync = promisify(execFile);

function dockerEnv(endpoint: E2eDockerEndpoint): Record<string, string | undefined> {
	const env: Record<string, string | undefined> = {
		...process.env,
		DOCKER_CONFIG: endpoint.configDir
	};
	delete env.DOCKER_CONTEXT;
	return env;
}

function spawnDockerContainer(
	endpoint: E2eDockerEndpoint,
	prefix: readonly string[],
	args: readonly string[],
	timeoutMs: number
): Promise<number> {
	ensureIsolatedDockerConfig(endpoint.configDir);
	return new Promise((resolveCode) => {
		const child = spawn('docker', [...prefix, ...args], {
			env: dockerEnv(endpoint),
			stdio: 'inherit'
		});
		const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs);
		child.on('error', () => {
			clearTimeout(timer);
			resolveCode(1);
		});
		child.on('close', (code) => {
			clearTimeout(timer);
			resolveCode(code ?? 1);
		});
	});
}

/** Build a real Docker CLI executor pinned to one socket and isolated DOCKER_CONFIG. */
export function createCliDockerExecutor(
	endpoint: E2eDockerEndpoint = resolveE2eDockerEndpoint()
): E2eDockerExecutor {
	const prefix = ['--host', `unix://${endpoint.socket}`];
	const runExec = async (args: string[], timeoutMs = 30_000) => {
		ensureIsolatedDockerConfig(endpoint.configDir);
		return await execFileAsync('docker', [...prefix, ...args], {
			env: dockerEnv(endpoint),
			timeout: timeoutMs,
			maxBuffer: 8 * 1024 * 1024
		});
	};
	return {
		async inspectImage(image) {
			try {
				await runExec(['image', 'inspect', image], 15_000);
				return true;
			} catch {
				return false;
			}
		},
		async pullImage(image) {
			try {
				await runExec(['pull', image], 300_000);
			} catch (error) {
				const detail = (error as { stderr?: string }).stderr?.trim() ?? String(error);
				throw new ExpectedCliError(`Failed to pull E2E image "${image}". ${detail}`);
			}
		},
		runContainer: (args, timeoutMs) => spawnDockerContainer(endpoint, prefix, args, timeoutMs),
		async removeContainer(name) {
			try {
				await runExec(['rm', '-f', name], 15_000);
			} catch {
				// container already removed
			}
		},
		async listOwnedContainers(ownerLabel) {
			const filter = ownerLabel
				? `label=harness.e2e.owner=${ownerLabel}`
				: 'label=harness.e2e.owner';
			const { stdout } = await runExec(['ps', '-aq', '--filter', filter], 15_000);
			return stdout
				.split('\n')
				.map((s) => s.trim())
				.filter(Boolean);
		}
	};
}

async function writeSecretEnvFile(
	config: E2eConfig,
	artifactsDir: string
): Promise<string | undefined> {
	const names = config.credentials?.envFromVault ?? [];
	if (names.length === 0) return undefined;
	const lines: string[] = [];
	for (const name of names) {
		const value = process.env[name];
		if (value !== undefined) lines.push(`${name}=${value}`);
	}
	if (lines.length === 0) return undefined;
	const file = join(artifactsDir, '.e2e-runtime-secrets.env');
	await writeFile(file, `${lines.join('\n')}\n`, { mode: 0o400 });
	return file;
}

/** Reap any leftover E2E containers matching harness.e2e.owner. */
export async function reapE2eContainers(
	ownerLabel?: string,
	executor: E2eDockerExecutor = createCliDockerExecutor()
): Promise<string[]> {
	const ids = await executor.listOwnedContainers(ownerLabel);
	for (const id of ids) await executor.removeContainer(id);
	return ids;
}

function finalRunExitCode(containerCode: number, videos: readonly { ok: boolean }[]): number {
	if (containerCode !== 0) return containerCode;
	return videos.some((v) => !v.ok) ? 1 : 0;
}

function resolveSuiteOverrides(config: E2eConfig, options: E2eRunOptions) {
	const suite = config.suites[options.suite];
	return {
		profile: options.profile ?? suite.profile ?? config.gate.defaultProfile,
		seed: options.seed ?? config.gate.defaultSeed,
		target: options.target ?? suite.target ?? 'local',
		budgetMode: options.budgetMode ?? config.budgets?.prMode ?? 'warn'
	};
}

async function prepareContainerLaunch(options: E2eRunOptions) {
	const cwd = resolve(options.cwd ?? process.cwd());
	const configPath = resolve(cwd, options.configPath ?? 'harness.e2e.json');
	const config = await loadE2eConfigFile(configPath);
	const suite = config.suites[options.suite];
	if (!suite) throw new ExpectedCliError(`Unknown E2E suite "${options.suite}" in ${configPath}.`);
	if (suite.runtime !== 'container') {
		throw new ExpectedCliError(
			`Suite "${options.suite}" requires runtime "${suite.runtime}" (Mac host required; not runnable in Linux container).`
		);
	}
	const containerName = `harness-e2e-${randomBytes(4).toString('hex')}`;
	const artifactsDir = resolve(
		options.artifactsDir ?? join(cwd, '.harness', 'e2e-artifacts', containerName)
	);
	await mkdir(artifactsDir, { recursive: true });
	const focusedFile = await writeFocusedConfig(config, options, artifactsDir, containerName);
	const secretEnvFile = await writeSecretEnvFile(config, artifactsDir);
	const overrides = resolveSuiteOverrides(config, options);
	const ownerLabel = options.taskId ?? process.env.HARNESS_TRACKER_ITEM ?? 'local';
	const dockerArgs = buildContainerRunArgs({
		config,
		containerName,
		ownerLabel,
		workspaceDir: cwd,
		artifactsDir,
		suiteName: options.suite,
		focusedFile,
		secretEnvFile,
		...overrides
	});
	return { config, suite, containerName, artifactsDir, secretEnvFile, dockerArgs };
}

/** Run one containerized E2E suite from harness.e2e.json with hardened flags and cleanup. */
export async function runE2eContainerSuite(
	options: E2eRunOptions,
	executor: E2eDockerExecutor = createCliDockerExecutor(),
	probe?: FfprobeRunner
): Promise<E2eRunResult> {
	const prep = await prepareContainerLaunch(options);
	if (options.dryRun) {
		if (prep.secretEnvFile) await rm(prep.secretEnvFile, { force: true });
		return {
			exitCode: 0,
			containerName: prep.containerName,
			artifactsDir: prep.artifactsDir,
			image: prep.config.image,
			runtimeUsed: 'container',
			dockerArgs: prep.dockerArgs,
			videos: []
		};
	}
	if (!(await executor.inspectImage(prep.config.image))) {
		await executor.pullImage(prep.config.image);
	}
	try {
		const containerCode = await executor.runContainer(
			prep.dockerArgs,
			prep.suite.timeoutMs ?? prep.config.resources.timeoutMs
		);
		const videos = await findAndValidateVideos(prep.artifactsDir, probe);
		return {
			exitCode: finalRunExitCode(containerCode, videos),
			containerName: prep.containerName,
			artifactsDir: prep.artifactsDir,
			image: prep.config.image,
			runtimeUsed: 'container',
			dockerArgs: prep.dockerArgs,
			videos
		};
	} finally {
		await executor.removeContainer(prep.containerName);
		if (prep.secretEnvFile) await rm(prep.secretEnvFile, { force: true });
	}
}
