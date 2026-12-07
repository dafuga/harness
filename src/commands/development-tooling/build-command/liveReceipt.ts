// @harness-uid u_kw7hf3onif
import { isAbsolute } from 'node:path';
import { z } from 'zod';
import { GitAdapter } from '../../../adapters/git-source-history/GitAdapter';
import { ExpectedCliError } from '../../../core/errors';
import { listedTaskBuild } from './buildTaskSchema';
import type { LiveReceipt } from './liveReceipt.types';

const projectPath = z
	.string()
	.min(1)
	.refine(
		(path) =>
			!path.startsWith('-') &&
			!path.includes('\\') &&
			!path.includes('\0') &&
			path
				.split('/')
				.every((part) => part.length > 0 && part !== '.' && part !== '..' && part !== '.git')
	);
const unit = z.object({
	id: z.string(),
	title: z.string(),
	source: projectPath,
	responsibility: z.string(),
	contract: projectPath
});
const blob = z.object({
	path: projectPath,
	hash: z.string().regex(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/)
});
const sizeVerdictSchema = z.object({
	size: z.enum(['desktop', 'tablet', 'phone']),
	theme: z.enum(['light', 'dark']),
	verdict: z.enum(['pass', 'fail', 'not judged']),
	viewport: z.string().optional(),
	failures: z.number().int().nonnegative(),
	why: z.string().optional()
});
const pageJudgmentSchema = z.object({
	part: z.string().min(1),
	verdict: z.enum(['pass', 'fail']),
	sizes: z.array(sizeVerdictSchema),
	judged: z.number().int().nonnegative(),
	passed: z.number().int().nonnegative(),
	failed: z.number().int().nonnegative()
});
const receiptSchema = z.object({
	schemaVersion: z.literal(1),
	mode: z.literal('live'),
	item: z.string(),
	kind: z.enum(['component', 'page', 'feature']),
	name: z.string().min(1),
	goal: z.string().min(1),
	budgetUsd: z.number().positive(),
	costUsd: z.number().nonnegative(),
	inventoryMinutes: z.number().nonnegative(),
	status: z.enum([
		'recording-inventory',
		'awaiting-design',
		'routing-design',
		'design-routed',
		'registering-target',
		'queued-task',
		'parts-built',
		'built',
		'build-blocked',
		'cancelled'
	]),
	taskBuild: listedTaskBuild.optional(),
	pageJudgment: pageJudgmentSchema.optional(),
	designRoute: z
		.object({ item: z.string(), model: z.string(), cli: z.string(), effort: z.string() })
		.optional(),
	designTier: z.enum(['variant', 'page', 'core']).optional(),
	stages: z.array(
		z.enum([
			'inventory',
			'design',
			'review',
			'contracts',
			'check-data',
			'code',
			'tester',
			'e2e',
			'video'
		])
	),
	inventory: z.object({
		baseCommit: blob.shape.hash,
		operation: z.enum(['change', 'create']),
		target: unit.nullable(),
		specification: blob.nullable(),
		components: z.array(unit),
		canvases: z.array(blob)
	})
});

export function buildBranch(item: string) {
	if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/.test(item))
		throw new ExpectedCliError('Invalid build item.');
	return 'build/' + item;
}

/** A committed `build.json` as a receipt, or what makes it unreadable. */
export function parseLiveReceipt(data: string): { receipt?: LiveReceipt; problem?: string } {
	let saved: unknown;
	try {
		saved = JSON.parse(data);
	} catch {
		return { problem: 'build.json is not JSON' };
	}
	const parsed = receiptSchema.safeParse(saved);
	if (parsed.success) return { receipt: parsed.data as LiveReceipt };
	const [issue] = parsed.error.issues;
	return { problem: `build.json ${issue.path.join('.')}: ${issue.message}` };
}

export async function readLiveReceipt(item: string) {
	const git = new GitAdapter(process.cwd());
	const ref = 'refs/heads/' + buildBranch(item);
	const commit =
		(await git.attempt(['rev-parse', '--verify', ref])) ??
		(await git.attempt(['rev-parse', '--verify', 'refs/remotes/origin/' + buildBranch(item)]));
	if (!commit) return undefined;
	const data = await git.attempt(['show', commit + ':build.json']);
	if (!data) throw new ExpectedCliError('Existing build branch has no receipt.');
	const { receipt } = parseLiveReceipt(data);
	if (receipt?.item !== item)
		throw new ExpectedCliError('Existing branch contains a different build receipt.');
	return { commit, receipt };
}

/** A remote this computer holds as files, so a push to it reaches nobody else. */
const onThisComputer = (url: string) => isAbsolute(url) || /^(file:\/\/|\.\.?\/)/.test(url);

/**
 * Run one live build action, then push its receipt branch to origin, after a failed action
 * too: the counts read there must hold every computer's passes.
 */
export async function publishingReceipt<T>(item: string, run: () => Promise<T>) {
	try {
		return await run();
	} finally {
		await publishLiveReceipt(item);
	}
}

/**
 * Push `build/<item>` to origin, never forced. The receipt is already safe on this computer, so
 * a push that cannot be made is reported on stderr and leaves the run's outcome as it is. A MOCK
 * rehearsal publishes only to a repository on this computer.
 */
async function publishLiveReceipt(item: string) {
	const git = new GitAdapter(process.cwd());
	const branch = buildBranch(item);
	const ref = 'refs/heads/' + branch;
	try {
		if ((await git.attempt(['rev-parse', '--verify', ref])) === undefined) return;
		const url = await git.run(['remote', 'get-url', '--push', 'origin']);
		if (process.env.HARNESS_BUILD_MOCK_RUNNER === '1' && !onThisComputer(url.trim()))
			console.error(`MOCK: receipt branch ${branch} is not pushed to origin.`);
		else await git.run(['push', '--quiet', 'origin', `${ref}:${ref}`]);
	} catch (error) {
		const reason = error instanceof Error ? error.message : String(error);
		console.error(
			`Receipt branch ${branch} was not pushed to origin: ${reason}\nPush it with: git push origin ${branch}`
		);
	}
}

/** Commit only build.json on the item branch. Publish by compare-and-swap, preserving all base files. */
export async function writeLiveReceipt(receipt: LiveReceipt, previous?: string) {
	const git = new GitAdapter(process.cwd());
	const parent = previous ?? receipt.inventory.baseCommit;
	const ref = 'refs/heads/' + buildBranch(receipt.item);
	const checkedOut = await git.run(['worktree', 'list', '--porcelain', '-z']);
	if (checkedOut.split('\0').includes('branch ' + ref))
		throw new ExpectedCliError('Run this operation from a worktree outside the receipt branch.');
	const entries = (await git.run(['ls-tree', '-z', parent])).split('\0').filter(Boolean);
	const existing = entries.some((entry) => entry.endsWith('\tbuild.json'));
	if (!previous && existing)
		throw new ExpectedCliError(
			'The base already contains build.json. Start from the source branch.'
		);
	const blob = await git.run(['hash-object', '-w', '--stdin'], {
		input: JSON.stringify(receipt, null, 2) + '\n'
	});
	const nextEntries = entries.filter((entry) => !entry.endsWith('\tbuild.json'));
	nextEntries.push('100644 blob ' + blob + '\tbuild.json');
	const tree = await git.run(['mktree', '-z'], { input: nextEntries.join('\0') + '\0' });
	const next = await git.run(['commit-tree', tree, '-p', parent], {
		input: 'chore: record Harness build progress\n'
	});
	const local = await git.attempt(['rev-parse', '--verify', ref]);
	if (local !== previous && local !== undefined)
		throw new ExpectedCliError('Build receipt changed concurrently. Read status and continue.');
	const swap = await git.exec(['update-ref', ref, next, local ?? '0'.repeat(parent.length)]);
	if (swap.code)
		throw new ExpectedCliError('Build receipt changed concurrently. Read status and continue.');
	return next;
}
