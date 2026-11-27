// @harness-uid u_ymrcybx25k
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { pipeline } from 'node:stream/promises';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { ModuleTaskRunError } from '../module-task-runner-adapter/ModuleTaskRunError';
import { reconcileDockerWorkspace } from './reconcileDockerWorkspace';
import type { DockerTaskDaemon } from '../ManagedProviderDockerAdapter.types';

export const bunCache = '.cache/harness/bun';
export const storagePath = '/storage';
const portableMetadata = ['--no-acls', '--no-xattrs'];
const exclude = ['.git', 'node_modules', bunCache, '.cache/harness/task-worktrees'].map(
	(path) => `--exclude=${path}`
);

export function workspaceVolume(owner: string): string {
	return `harness-task-${owner}`;
}

export function workspaceSubpath(cwd: string): string {
	return `"volume-subpath=${basename(cwd).replaceAll('"', '""')}"`;
}

export async function seedDockerWorkspace(
	daemon: DockerTaskDaemon,
	storage: string,
	cwd: string,
	signal: AbortSignal
): Promise<void> {
	await transfer(
		[
			'tar',
			'--one-file-system',
			...portableMetadata,
			...exclude,
			'-C',
			dirname(cwd),
			'-cf',
			'-',
			'--',
			basename(cwd)
		],
		['docker', '--host', daemon.host, 'cp', '-a', '-', `${storage}:${storagePath}`],
		daemon.env,
		AbortSignal.any([signal, AbortSignal.timeout(120_000)])
	).catch((error: unknown) => {
		signal.throwIfAborted();
		throw new ModuleTaskRunError('Could not stage the worktree in the Docker volume.', {
			cause: error
		});
	});
}

export async function recoverDockerWorkspace(
	daemon: DockerTaskDaemon,
	storage: string,
	cwd: string
): Promise<void> {
	const directory = await mkdtemp(join(tmpdir(), 'harness-docker-workspace-'));
	try {
		await transfer(
			['docker', '--host', daemon.host, 'cp', `${storage}:${storagePath}/${basename(cwd)}/.`, '-'],
			[
				'tar',
				'--no-same-owner',
				'--no-same-permissions',
				...portableMetadata,
				...exclude,
				'-C',
				directory,
				'-xf',
				'-'
			],
			daemon.env,
			AbortSignal.timeout(120_000)
		);
		await reconcileDockerWorkspace(directory, cwd);
	} catch (error) {
		throw new ModuleTaskRunError('Could not restore edits from the Docker workspace.', {
			cause: error
		});
	} finally {
		await rm(directory, { recursive: true, force: true });
	}
}

async function transfer(
	from: string[],
	to: string[],
	environment: DockerTaskDaemon['env'],
	signal: AbortSignal
): Promise<void> {
	signal.throwIfAborted();
	const env = { ...environment, COPYFILE_DISABLE: '1' };
	const source = spawn(from[0], from.slice(1), {
		env,
		signal,
		stdio: ['ignore', 'pipe', 'ignore']
	});
	const target = spawn(to[0], to.slice(1), { env, signal, stdio: ['pipe', 'ignore', 'ignore'] });
	const sourceExit = once(source, 'close');
	const targetExit = once(target, 'close');
	const copy = pipeline(source.stdout, target.stdin, { signal });
	try {
		const [[readCode], [writeCode]] = await Promise.all([sourceExit, targetExit, copy]);
		if (readCode !== 0 || writeCode !== 0)
			throw new ModuleTaskRunError('Workspace archive transfer failed.');
	} finally {
		source.kill();
		target.kill();
		await Promise.allSettled([sourceExit, targetExit, copy]);
	}
}
