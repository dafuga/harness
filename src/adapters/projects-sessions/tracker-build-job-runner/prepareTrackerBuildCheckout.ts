// @harness-uid u_s4rvfly4k6
import { mkdtemp, realpath, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { GitAdapter } from '../../git-source-history/GitAdapter';
import type { TrackerBuildJob } from '../../../services/projects-sessions/tracker-build-jobs/trackerBuildJobs.types';

export function trackerBuildGitOptions(signal: AbortSignal) {
	return { signal, timeoutMs: 20_000 };
}

export function trackerBuildRef(job: TrackerBuildJob) {
	return 'refs/heads/build/' + job.item;
}

export function trackerBuildStepRef(job: TrackerBuildJob) {
	return (
		'refs/heads/tracker-build/' +
		job.item +
		'/' +
		job.kind +
		'-' +
		job.question.match(/[a-f0-9]{12}/)?.[0]
	);
}

export function publishedPlanCommit(job: TrackerBuildJob): string | undefined {
	const prefix = `https://github.com/${job.design.repo}/tree/`;
	return job.input.links?.flatMap(({ url }) => {
		if (!url.startsWith(prefix)) return [];
		const commit = /^([a-f0-9]{40})\/output\/build-plans\//.exec(url.slice(prefix.length));
		return commit ? [commit[1]] : [];
	})[0];
}

export async function prepareTrackerBuildCheckout(
	job: TrackerBuildJob,
	root: string,
	signal: AbortSignal
) {
	const project = await realpath(root);
	const git = new GitAdapter(project);
	const top = await git.run(['rev-parse', '--show-toplevel'], trackerBuildGitOptions(signal));
	if ((await realpath(top)) !== project || !(await stat(project)).isDirectory())
		throw new Error('The project folder is unavailable');
	await assertOrigin(git, job.design.repo, signal);
	const plan = job.kind === 'build' ? publishedPlanCommit(job) : undefined;
	const base = plan ?? job.design.commit;
	if (
		!(await git.attempt(
			['rev-parse', '--verify', base + '^{commit}'],
			trackerBuildGitOptions(signal)
		))
	)
		await git.run(['fetch', '--no-tags', 'origin', base], trackerBuildGitOptions(signal));
	const resume = job.kind === 'build' && (await fetchBuildReceipt(git, job, signal));
	const parent = await mkdtemp(join(tmpdir(), 'tracker-build-job-'));
	const cwd = join(parent, 'worktree');
	const close = async () => {
		await git.attempt(['worktree', 'remove', '--force', cwd]);
		await rm(parent, { recursive: true, force: true });
	};
	try {
		const source = resume ? await resumedSource(git, job, base, signal) : base;
		await git.run(['worktree', 'add', '--detach', cwd, source], trackerBuildGitOptions(signal));
		return { cwd, resume, close };
	} catch (error) {
		await close();
		throw error;
	}
}

async function assertOrigin(git: GitAdapter, repo: string, signal: AbortSignal) {
	const canonical =
		/^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([\w.-]+\/[\w.-]+?)(?:\.git)?$/i;
	for (const flags of [[], ['--push', '--all']]) {
		const origins = (
			await git.run(['remote', 'get-url', ...flags, 'origin'], trackerBuildGitOptions(signal))
		).split('\n');
		if (!origins.every((origin) => canonical.exec(origin)?.[1].toLowerCase() === repo))
			throw new Error('The configured Git origin does not match the approved canvas');
	}
}

async function fetchBuildReceipt(git: GitAdapter, job: TrackerBuildJob, signal: AbortSignal) {
	const ref = trackerBuildRef(job);
	const remote = 'refs/remotes/origin/build/' + job.item;
	const local = await git.attempt(['rev-parse', '--verify', ref], trackerBuildGitOptions(signal));
	const probe = await git.exec(
		['ls-remote', '--exit-code', 'origin', ref],
		trackerBuildGitOptions(signal)
	);
	if (probe.code === 2) return Boolean(local);
	if (probe.code !== 0) throw new Error('The build receipt could not be checked');
	await git.run(
		['fetch', '--no-tags', 'origin', ref + ':' + remote],
		trackerBuildGitOptions(signal)
	);
	const published = await git.run(
		['rev-parse', '--verify', remote],
		trackerBuildGitOptions(signal)
	);
	if (local && local !== published) await reconcileReceipt(git, ref, { local, published }, signal);
	return true;
}

async function reconcileReceipt(
	git: GitAdapter,
	ref: string,
	{ local, published }: { local: string; published: string },
	signal: AbortSignal
) {
	if (
		(await git.attempt(
			['merge-base', '--is-ancestor', published, local],
			trackerBuildGitOptions(signal)
		)) !== undefined
	)
		return;
	await git.run(['merge-base', '--is-ancestor', local, published], trackerBuildGitOptions(signal));
	await git.run(['update-ref', ref, published, local], trackerBuildGitOptions(signal));
}

async function resumedSource(
	git: GitAdapter,
	job: TrackerBuildJob,
	base: string,
	signal: AbortSignal
) {
	const ref = trackerBuildStepRef(job);
	const tracked = ref.replace('refs/heads/', 'refs/remotes/origin/');
	const fetched = await git.attempt(
		['fetch', '--no-tags', 'origin', ref + ':' + tracked],
		trackerBuildGitOptions(signal)
	);
	if (fetched === undefined) return base;
	await git.run(['merge-base', '--is-ancestor', base, tracked], trackerBuildGitOptions(signal));
	return git.run(['rev-parse', tracked], trackerBuildGitOptions(signal));
}
