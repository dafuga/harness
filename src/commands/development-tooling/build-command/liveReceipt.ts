// @harness-uid u_kw7hf3onif
import { z } from 'zod';
import { GitAdapter } from '../../../adapters/git-source-history/GitAdapter';
import { ExpectedCliError } from '../../../core/errors';
import { listedTaskBuild } from './componentRegistryRun';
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

export async function readLiveReceipt(item: string) {
	const git = new GitAdapter(process.cwd());
	const ref = 'refs/heads/' + buildBranch(item);
	const commit =
		(await git.attempt(['rev-parse', '--verify', ref])) ??
		(await git.attempt(['rev-parse', '--verify', 'refs/remotes/origin/' + buildBranch(item)]));
	if (!commit) return undefined;
	const data = await git.attempt(['show', commit + ':build.json']);
	if (!data) throw new ExpectedCliError('Existing build branch has no receipt.');
	const parsed = receiptSchema.safeParse(JSON.parse(data));
	if (!parsed.success || parsed.data.item !== item)
		throw new ExpectedCliError('Existing branch contains a different build receipt.');
	return { commit, receipt: parsed.data as LiveReceipt };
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
