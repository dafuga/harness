// @harness-uid u_sbz3zzk4fx
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { ExpectedCliError } from '../../src/core/errors';
import { checkGit } from './checkGit';
import type { CheckRequest, CheckResult } from './sharedCheck.types';

export async function trackerNote(item: string, text: string): Promise<void> {
	await runTrackerCli(['note', item, text]);
}

export async function trackerAlert(item: string, text: string): Promise<void> {
	await runTrackerCli(['alert', item, text]);
}

export async function trackerRecordReceipt(
	request: CheckRequest,
	result: Pick<CheckResult, 'base' | 'tree' | 'testedCommit' | 'mode' | 'checks'>
): Promise<void> {
	if (!result.base || !result.tree || (result.mode !== 'focused' && result.mode !== 'release'))
		return;
	const slug = githubSlug(request.repo);
	if (!slug) return;
	await runTrackerCli([
		'land',
		'--record-receipt',
		slug,
		result.base,
		result.tree,
		result.testedCommit ?? request.commit,
		result.mode,
		String(result.checks.length),
		request.id
	]);
}

function githubSlug(repo: string): string | undefined {
	try {
		const remote = checkGit(repo, ['remote', 'get-url', 'origin']);
		const match =
			/^(?:git@github\.com:|https:\/\/github\.com\/|ssh:\/\/git@github\.com\/)([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/i.exec(
				remote
			);
		return match?.[1].toLowerCase();
	} catch {
		return undefined;
	}
}

async function runTrackerCli(args: string[]): Promise<void> {
	const local = join(homedir(), '.local', 'bin', 'tracker');
	const child = Bun.spawn([existsSync(local) ? local : 'tracker', ...args], {
		stdin: 'ignore',
		stdout: 'ignore',
		stderr: 'ignore'
	});
	const timeout = setTimeout(() => child.kill(), 10_000);
	try {
		if ((await child.exited) !== 0) throw new ExpectedCliError('Tracker CLI command failed.');
	} finally {
		clearTimeout(timeout);
	}
}
