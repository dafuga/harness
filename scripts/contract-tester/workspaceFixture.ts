// @harness-uid u_x3o7sqvzre
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { NodeCase } from './caseSchema.types';

export async function makeWorkspace(test: NodeCase) {
	if (!needsWorkspace(test)) return undefined;
	const parent = process.env.HARNESS_CONTRACT_TMPDIR;
	if (!parent) throw new Error('Missing isolated workspace parent.');
	const path = await mkdtemp(join(parent, 'repo-'));
	const close = () => rm(path, { force: true, recursive: true });
	try {
		const result = Bun.spawnSync(
			['/usr/bin/git', 'init', '--quiet', '--initial-branch=main', '--template=', path],
			{
				stdin: 'ignore',
				stdout: 'ignore',
				stderr: 'ignore'
			}
		);
		if (result.exitCode !== 0) throw new Error('Cannot initialize the empty Git fixture.');
		return { path, close };
	} catch (error) {
		await close();
		throw error;
	}
}

export function needsWorkspace(test: NodeCase): boolean {
	const inputs = [...(test.construct ?? [])];
	if (test.kind === 'call' || test.kind === 'failure') inputs.push(...test.args);
	else if (test.kind === 'transition' && test.args) inputs.push(...test.args);
	else if (test.kind === 'flow-replay') {
		for (const step of test.steps) inputs.push(...step.args);
	}
	return inputs.some((input) => 'workspace' in input);
}
