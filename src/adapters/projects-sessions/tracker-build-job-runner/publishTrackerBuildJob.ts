// @harness-uid u_6ql775ifts
import { readFile, realpath } from 'node:fs/promises';
import { isAbsolute, join, relative, sep } from 'node:path';
import { z } from 'zod';
import { GitAdapter } from '../../git-source-history/GitAdapter';
import type { TrackerBuildJob } from '../../../services/projects-sessions/tracker-build-jobs/trackerBuildJobs.types';
import type { TrackerArtifact } from '../../../utils/projects-sessions/trackerPlanning.types';
import {
	trackerBuildGitOptions,
	trackerBuildRef,
	trackerBuildStepRef
} from './prepareTrackerBuildCheckout';

const planReceipt = z.object({
	mode: z.literal('plan'),
	name: z.string(),
	designRevision: z.string(),
	imageFolder: z.string(),
	pictures: z.array(z.object({ name: z.string(), file: z.string().regex(/^[\w-]+\.png$/) }))
});

const buildReceipt = z.object({ status: z.enum(['built', 'build-blocked']) });
const designReceipt = z.object({
	mode: z.literal('design'),
	status: z.literal('review'),
	page: z.string(),
	canvas: z.string().regex(/^(?:designs\/)?[a-z\d][a-z\d-]{0,63}$/i),
	base: z.object({ revision: z.string() }),
	pictures: z.array(z.string()).min(1).max(24),
	diffs: z.array(z.string()).max(24).optional()
});

export async function publishTrackerBuildJob(
	job: TrackerBuildJob,
	value: unknown,
	cwd: string,
	signal: AbortSignal
): Promise<TrackerArtifact> {
	const git = new GitAdapter(cwd);
	switch (job.kind) {
		case 'plan':
			return publishPlan(job, value, git, signal);
		case 'design-change':
			return publishDesign(job, value, git, signal);
		case 'build':
			return publishBuild(job, value, git, signal);
	}
	throw new Error('Unknown Tracker build job');
}

async function publishPlan(
	job: TrackerBuildJob,
	value: unknown,
	git: GitAdapter,
	signal: AbortSignal
) {
	const plan = planReceipt.parse(value);
	const path = `output/build-plans/${encodeURIComponent(job.page)}/`;
	if (
		plan.name !== job.page ||
		plan.designRevision !== job.design.commit ||
		!plan.imageFolder.startsWith(path) ||
		!/^run-[a-zA-Z0-9]+$/.test(plan.imageFolder.slice(path.length))
	)
		throw new Error('Plan receipt does not match the approved page');
	const runDir = await realpath(join(git.root, plan.imageFolder));
	if (!runDir.startsWith((await realpath(git.root)) + sep))
		throw new Error('Plan directory is outside the worktree');
	const text = await readFile(join(runDir, 'plan.txt'), 'utf8');
	const head = await commitAndPush(
		job,
		git,
		[plan.imageFolder, 'designs/pages/' + encodeURIComponent(job.page) + '.json'],
		signal
	);
	const url = `https://github.com/${job.design.repo}`;
	return {
		summary: text.slice(0, 8_000),
		pages: [{ name: job.page }],
		links: [
			{ label: 'Plan run and picture sheet', url: `${url}/tree/${head}/${plan.imageFolder}` },
			...plan.pictures.slice(0, 24).map(({ name, file }) => ({
				kind: 'image' as const,
				label: name,
				url: `${url}/blob/${head}/${plan.imageFolder}/${file}`
			}))
		]
	};
}

async function publishDesign(
	job: TrackerBuildJob,
	value: unknown,
	git: GitAdapter,
	signal: AbortSignal
) {
	const receipt = designReceipt.parse(value);
	if (receipt.page !== job.page) throw new Error('Design receipt does not match the approved page');
	if (receipt.base.revision !== job.design.commit)
		throw new Error('Design receipt does not match the approved design revision');
	const folder = receipt.canvas.startsWith('designs/')
		? receipt.canvas
		: 'designs/' + receipt.canvas;
	const pictures = [...new Set([...(receipt.diffs ?? []), ...receipt.pictures])].slice(0, 24);
	const root = await realpath(git.root);
	const paths = await Promise.all(
		pictures.map(async (picture) => {
			const file = await realpath(isAbsolute(picture) ? picture : join(root, picture));
			const path = relative(root, file);
			if (path.startsWith('..' + sep) || isAbsolute(path) || !path.endsWith('.png'))
				throw new Error('Design picture is outside the worktree or is not a PNG');
			return path;
		})
	);
	const head = await commitAndPush(job, git, [folder, ...paths], signal);
	if (head === job.design.commit) throw new Error('The design command produced no revision');
	const remote = `https://github.com/${job.design.repo}`;
	return {
		pages: [{ name: job.page }],
		links: [
			{ label: 'Revised design canvas', url: `${remote}/tree/${head}/${folder}` },
			...paths.map((path) => ({
				kind: 'image' as const,
				label: path.split(sep).at(-1)!,
				url: `${remote}/blob/${head}/${path.split(sep).map(encodeURIComponent).join('/')}`
			}))
		]
	};
}

async function publishBuild(
	job: TrackerBuildJob,
	value: unknown,
	git: GitAdapter,
	signal: AbortSignal
) {
	const { status } = buildReceipt.parse(value);
	const ref = trackerBuildRef(job);
	const receipt = await git.run(['rev-parse', '--verify', ref], trackerBuildGitOptions(signal));
	const head = await pushBuildRefs(job, git, receipt, signal);
	const root = `https://github.com/${job.design.repo}`;
	return {
		summary:
			status === 'built'
				? 'Page build finished.'
				: 'Page build blocked. Review the receipt for the failing step.',
		pages: [{ name: job.page }],
		links: [
			...(job.input.links?.filter(({ kind }) => kind === 'image') ?? []),
			{ label: 'Build receipt', url: `${root}/blob/${receipt}/build.json` },
			{ label: 'Built commits', url: `${root}/tree/${head}` }
		]
	};
}

export async function checkpointTrackerBuildJob(
	job: TrackerBuildJob,
	cwd: string,
	signal: AbortSignal
) {
	if (job.kind !== 'build') return;
	const git = new GitAdapter(cwd);
	const receipt = await git.attempt(
		['rev-parse', '--verify', trackerBuildRef(job)],
		trackerBuildGitOptions(signal)
	);
	if (receipt) await pushBuildRefs(job, git, receipt, signal).catch(() => signal.throwIfAborted());
}

async function pushBuildRefs(
	job: TrackerBuildJob,
	git: GitAdapter,
	receipt: string,
	signal: AbortSignal
) {
	const head = await git.run(['rev-parse', 'HEAD'], trackerBuildGitOptions(signal));
	await git.run(
		[
			'push',
			'--atomic',
			'origin',
			receipt + ':' + trackerBuildRef(job),
			head + ':' + trackerBuildStepRef(job)
		],
		trackerBuildGitOptions(signal)
	);
	return head;
}

async function commitAndPush(
	job: TrackerBuildJob,
	git: GitAdapter,
	paths: string[],
	signal: AbortSignal
) {
	await git.run(['add', '--force', '--', ...paths], trackerBuildGitOptions(signal));
	if (
		(await git.attempt(['diff', '--cached', '--quiet'], trackerBuildGitOptions(signal))) ===
		undefined
	)
		await git.run(
			['commit', '-m', 'chore: publish Tracker ' + job.kind + ' output'],
			trackerBuildGitOptions(signal)
		);
	return pushSource(job, git, signal);
}

async function pushSource(job: TrackerBuildJob, git: GitAdapter, signal: AbortSignal) {
	const head = await git.run(['rev-parse', 'HEAD'], trackerBuildGitOptions(signal));
	await git.run(
		['push', 'origin', head + ':' + trackerBuildStepRef(job)],
		trackerBuildGitOptions(signal)
	);
	return head;
}
