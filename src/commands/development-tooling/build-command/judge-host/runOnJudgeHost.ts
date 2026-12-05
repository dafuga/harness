// @harness-uid u_kw7hf3onif
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BoundedCommandAdapter } from '../../../../adapters/execution-runtimes/BoundedCommandAdapter';
import { GitAdapter } from '../../../../adapters/git-source-history/GitAdapter';
import { ExpectedCliError } from '../../../../core/errors';
import type { JudgeAway, JudgeJob, JudgeResult } from './judgeHost.types';
import { prepareScript, runScript } from './judgeScripts';
import { snapshotTree } from './judgeSnapshot';

const connectMs = 90_000;
const pushMs = 180_000;

const fault = (away: JudgeAway, step: string, said: string) =>
	new ExpectedCliError(
		`Pictures are judged only on ${away.host}, and ${step} failed. This is a host fault, not the part's: ${said.trim().slice(-1200)}`
	);

/** Send the working tree, and the commits the job reads, to the repository on the judging host. */
async function send(away: JudgeAway, repo: string, id: string, commits: string[]) {
	const { link } = away;
	const ready = await link.run(prepareScript(link), Buffer.alloc(0), connectMs);
	if (ready.code !== 0) throw fault(away, 'reaching it', ready.stderr);
	const work = await snapshotTree(repo);
	const refs = [work, ...commits].map(
		(commit, at) => `${commit}:refs/harness/judge/${id}/${at ? at : 'work'}`
	);
	const { repository, args, env } = link.push;
	const pushed = await new GitAdapter(repo).exec(
		['push', '--no-verify', '--quiet', ...args, repository, ...refs],
		{ env, timeoutMs: pushMs }
	);
	if (pushed.code !== 0) throw fault(away, 'sending the tree to it', pushed.stderr);
}

async function packed(folder: string) {
	const ran = await new BoundedCommandAdapter().run('tar', ['-C', folder, '-cf', '-', '.'], {
		...{ env: { COPYFILE_DISABLE: '1' }, timeoutMs: connectMs },
		maxBuffer: 256 * 1024 * 1024
	});
	if (ran.code !== 0)
		throw new ExpectedCliError(`The judge's inputs were not packed: ${ran.stderr}`);
	return ran.stdout;
}

/**
 * Run one job on the judging host, in a copy of this working tree, and bring back what it left.
 * Anything that keeps it from running there is a host fault: nothing is judged here instead.
 */
export async function runOnJudgeHost(
	away: JudgeAway,
	repo: string,
	job: JudgeJob
): Promise<JudgeResult> {
	const id = `${Math.floor(Date.now() / 1000)}-${randomUUID().slice(0, 8)}`;
	await send(away, repo, id, job.commits ?? []);
	const script = runScript(away.link, id, away.from, job.command);
	const ran = await away.link.run(script, await packed(job.inputs), job.timeoutMs);
	if (ran.code !== 0) throw fault(away, 'the run there', ran.stderr);
	const folder = await mkdtemp(join(tmpdir(), 'judge-result-'));
	const unpacked = await new BoundedCommandAdapter().run('tar', ['-C', folder, '-xf', '-'], {
		...{ input: ran.stdout, timeoutMs: connectMs }
	});
	if (unpacked.code !== 0) throw fault(away, 'reading what came back', unpacked.stderr);
	const path = async (name: string) => (await readFile(join(folder, name), 'utf8')).trim();
	return {
		folder,
		remoteTree: await path('tree-path'),
		remoteResult: await path('result-path'),
		remove: () => rm(folder, { recursive: true, force: true })
	};
}
