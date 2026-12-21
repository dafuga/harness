import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { z } from 'zod';
import type { FactoryJsonRecord } from '../factoryBuild.types';

const exec = promisify(execFile);
const pullSchema = z.object({ number: z.number(), url: z.string(), isDraft: z.boolean() });
const openSchema = z.object({
	branch: z.string().regex(/^build\/[\w.-]+$/),
	baseBranch: z.string().regex(/^\w[\w./-]*$/),
	title: z.string().min(1).max(200),
	body: z.string(),
	draft: z.boolean()
});

async function gh(root: string, args: string[]) {
	const env = { ...process.env, GH_PROMPT_DISABLED: '1' };
	return (await exec('gh', args, { cwd: root, timeout: 60_000, env })).stdout.trim();
}

async function openPull(root: string, branch: string) {
	const fields = ['--state', 'open', '--json', 'number,url,isDraft'];
	const text = await gh(root, ['pr', 'list', '--head', branch, ...fields]);
	return z.array(pullSchema).parse(JSON.parse(text || '[]'))[0];
}

/** The build may have pushed this very commit already. That is not a failed push. */
export async function branchHolds(root: string, branch: string, commit: string) {
	const args = ['ls-remote', '--refs', 'origin', 'refs/heads/' + branch];
	const { stdout } = await exec('git', args, { cwd: root, timeout: 60_000 });
	return stdout.startsWith(commit + '\t');
}

/** `pull-request:open`: the branch's one open pull request, a draft while it needs review. */
export async function refineOpenPull(root: string, request: FactoryJsonRecord) {
	const { branch, baseBranch, title, body, draft } = openSchema.parse(request);
	const existing = await openPull(root, branch);
	if (!existing) {
		const text = ['--title', title, '--body', body, ...(draft ? ['--draft'] : [])];
		await gh(root, ['pr', 'create', '--head', branch, '--base', baseBranch, ...text]);
	} else if (existing.isDraft !== draft) {
		await gh(root, ['pr', 'ready', String(existing.number), ...(draft ? ['--undo'] : [])]);
	}
	const pull = await openPull(root, branch);
	if (pull?.isDraft !== draft) throw Error('GitHub did not confirm the pull request');
	return { number: pull.number, url: pull.url, draft };
}

const landSchema = z.object({
	pr: z.number().int().positive(),
	targets: z.array(z.string()).min(1),
	item: z.string().optional()
});

/** `land-factory:run`: LandFactory measures the refined parts again before it merges. */
export async function refineLand(root: string, request: FactoryJsonRecord) {
	const { pr, targets, item } = landSchema.parse(request);
	// Loaded here because the factory runner itself loads this handler.
	const { runLandFactory } = await import('../LandFactory/landFactoryRun');
	const result = await runLandFactory({ mode: 'direct', pr: String(pr), targets, item, root });
	return { status: result.status, mergeCommit: result.mergeCommit, note: result.note };
}
