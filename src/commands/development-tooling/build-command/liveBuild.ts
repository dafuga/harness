// @harness-uid u_kw7hf3onif
import { ExpectedCliError } from '../../../core/errors';
import { refuseDesignRouteWhenApproved } from './approvedBuildDesign';
import { routeBuildDesign } from './buildDesignRoute';
import { buildInventory } from './buildInventory';
import { buildRequest } from './buildStages';
import { resolveBuildItem, trackerBuildCall } from './buildTracker';
import { buildBranch, publishingReceipt, readLiveReceipt, writeLiveReceipt } from './liveReceipt';
import { advanceApprovedReview, isDeliveryReviewItem } from './reviewApprovalNext';
import {
	continueTaskBuild,
	positiveOption,
	prepareTaskBuild,
	requireApprovedPagePlan,
	startTaskBuild
} from './liveTaskBuild';
import type { BuildKind, BuildOptions } from './buildStages.types';
import type { LiveReceipt } from './liveReceipt.types';

export async function startLiveBuild(kind: BuildKind, name: string, options: BuildOptions) {
	const start = performance.now();
	const request = buildRequest(kind, name, options, options.from ?? '(pending)');
	const inventory = await buildInventory(kind, name);
	if (kind === 'page' && !options.from) await requireApprovedPagePlan(process.cwd(), name);
	const item = await resolveBuildItem(kind, name, options.from);
	const existing = await readLiveReceipt(item.id);
	if (existing)
		throw new ExpectedCliError(`Build ${item.id} already exists. Use status or continue.`);
	const receipt: LiveReceipt = {
		...request,
		item: item.id,
		goal: options.goal?.trim() ? request.goal : item.title,
		inventory,
		schemaVersion: 1,
		mode: 'live',
		status: 'recording-inventory',
		costUsd: 0,
		inventoryMinutes: (performance.now() - start) / 60_000
	};
	const taskBuild = await prepareTaskBuild(receipt, options);
	if (taskBuild) receipt.taskBuild = taskBuild;
	else await refuseDesignRouteWhenApproved(kind, name);
	const commit = await writeLiveReceipt(receipt);
	return publishingReceipt(item.id, () => recordInventory(receipt, commit, options));
}

async function recordInventory(receipt: LiveReceipt, commit: string, options: BuildOptions = {}) {
	const marker = `[build:${commit}] inventory`;
	const tracked = await resolveBuildItem(receipt.kind, receipt.name, receipt.item);
	const paths = receipt.inventory.target
		? [receipt.inventory.target.source, receipt.inventory.target.contract]
		: [];
	if (paths.length) await trackerBuildCall(['claim', receipt.item, ...paths]);
	if (!tracked.notes_log?.some((row) => (row.text ?? row.note)?.startsWith(marker))) {
		await trackerBuildCall([
			'note',
			receipt.item,
			`${marker} | ${receipt.kind} ${receipt.name} | ${receipt.inventory.operation} at ${receipt.inventory.baseCommit} | script | ${receipt.inventoryMinutes.toFixed(4)} minutes | USD 0 | budget USD ${receipt.budgetUsd} | receipt ${buildBranch(receipt.item)}:build.json`
		]);
	}
	receipt.status = 'awaiting-design';
	const inventoryCommit = await writeLiveReceipt(receipt, commit);
	if (receipt.taskBuild) return continueTaskBuild(receipt, inventoryCommit);
	return startOrRouteDesign(receipt, inventoryCommit, options);
}

async function startOrRouteDesign(receipt: LiveReceipt, commit: string, options: BuildOptions) {
	const built =
		receipt.kind === 'page' ? await startTaskBuild(receipt, commit, options) : undefined;
	if (built) return built;
	await refuseDesignRouteWhenApproved(receipt.kind, receipt.name);
	return routeBuildDesign(receipt, commit);
}

export async function manageLiveBuild(
	action: string,
	item: string,
	options: { concurrency?: string } = {}
) {
	const current = await readLiveReceipt(item);
	if (!current) {
		if (action === 'continue' && (await isDeliveryReviewItem(item)))
			return advanceApprovedReview(process.cwd(), item);
		throw new ExpectedCliError(
			'Unknown build item. Use its full ID and fetch its build branch on a new checkout.'
		);
	}
	const { receipt, commit } = current;
	if (action === 'status') return receipt;
	return publishingReceipt(item, async () => {
		if (receipt.status === 'cancelled') return receipt;
		if (action !== 'cancel') return resumeLiveBuild(receipt, commit, options);
		receipt.status = 'cancelled';
		await writeLiveReceipt(receipt, commit);
		return receipt;
	});
}

async function resumeLiveBuild(
	receipt: LiveReceipt,
	commit: string,
	options: { concurrency?: string } = {}
) {
	const concurrency = positiveOption(options.concurrency, '--concurrency', true);
	if (receipt.taskBuild && concurrency !== undefined) receipt.taskBuild.concurrency = concurrency;
	if (receipt.status === 'recording-inventory') return recordInventory(receipt, commit, options);
	if (receipt.taskBuild)
		return receipt.status === 'built' || receipt.status === 'parts-built'
			? receipt
			: continueTaskBuild(receipt, commit);
	if (receipt.status === 'awaiting-design' || receipt.status === 'routing-design')
		return startOrRouteDesign(receipt, commit, options);
	throw new ExpectedCliError(
		'The design route is recorded. The selected model requires the pipeline runner.'
	);
}
