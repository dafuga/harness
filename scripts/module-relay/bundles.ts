// @harness-uid u_h7kzqcy5y3
import { ModuleRelayError } from './ModuleRelayError';
import { GitAdapter } from '../../src/adapters/git-source-history/GitAdapter';
import { link, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import type { Assignment, CheckpointReceipt } from './protocol.types';

export async function readJson(path: string): Promise<unknown> {
	if ((await stat(path)).size > 16 * 1024) throw new ModuleRelayError('Relay JSON exceeds 16 KiB.');
	return JSON.parse(await readFile(path, 'utf8'));
}

export async function saveJson(path: string, value: Assignment | CheckpointReceipt) {
	const text = JSON.stringify(value) + '\n';
	const temporary = `${path}.${randomUUID()}.partial`;
	await writeFile(temporary, text, { flag: 'wx', mode: 0o600 });
	try {
		await link(temporary, path);
	} catch (error) {
		if (
			(error as NodeJS.ErrnoException).code !== 'EEXIST' ||
			(await readFile(path, 'utf8')) !== text
		)
			throw error;
	} finally {
		await rm(temporary, { force: true });
	}
}

export async function unbundle(git: GitAdapter, path: string, expected: string) {
	const bundle = resolve(path);
	if ((await git.run(['bundle', 'list-heads', bundle])) !== expected)
		throw new ModuleRelayError('Bundle advertises unexpected refs or revisions.');
	await git.run(['bundle', 'unbundle', bundle]);
}

export async function packRevision(git: GitAdapter, path: string, ref: string, source: string) {
	await git.run(['bundle', 'create', resolve(path), ref, `^${source}`]);
}
