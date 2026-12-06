// @harness-uid u_kw7hf3onif
import { z } from 'zod';
import { ExpectedCliError } from '../../../core/errors';
import { trackerBuildCall } from './buildTracker';
import { buildBranch, writeLiveReceipt } from './liveReceipt';
import type { LiveReceipt } from './liveReceipt.types';

const drawingModel = 'claude-haiku-5-5';
const drawingEffort = 'medium';
const drawingModelSpec = `${drawingModel}:${drawingEffort}`;
const drawingCli = 'claude';
const closedStatuses = new Set(['done', 'ignored', 'cancelled']);

const child = z.object({
	id: z.string(),
	parent: z.string().nullish(),
	title: z.string(),
	project: z.string().nullish(),
	status: z.string().nullish(),
	auto: z.union([z.string(), z.boolean()]).nullish(),
	deleted: z.union([z.boolean(), z.number()]).optional()
});

const drawingPrefix = (receipt: LiveReceipt) => `Designs for ${receipt.kind} ${receipt.name}`;
const matchesDrawingTitle = (title: string, prefix: string) =>
	title === prefix || title.startsWith(`${prefix} [build `);
const isOpenItem = (row: z.infer<typeof child>) =>
	!row.deleted && (!row.status || !closedStatuses.has(row.status));
const isRunningOrLaunched = (row: z.infer<typeof child>) =>
	Boolean(row.auto) || row.status === 'in_progress';

/** Only the caller that reserved child creation may create it. Retries recover its identity from Tracker. */
export async function routeBuildDesign(receipt: LiveReceipt, commit: string) {
	const title = `${drawingPrefix(receipt)} [build ${receipt.item}]`;
	const mayCreate = receipt.status === 'awaiting-design';
	if (mayCreate) {
		receipt.status = 'routing-design';
		commit = await writeLiveReceipt(receipt, commit);
	}
	const { item: design, created } = await resolveChild(receipt, title, mayCreate);
	buildBranch(design.id);
	if (created || !isRunningOrLaunched(design))
		await trackerBuildCall(['launch', design.id, '--model', drawingModelSpec]);
	receipt.designRoute = {
		item: design.id,
		model: drawingModel,
		cli: drawingCli,
		effort: drawingEffort
	};
	receipt.status = 'design-routed';
	await writeLiveReceipt(receipt, commit);
	return receipt;
}

async function findOpenDrawing(receipt: LiveReceipt) {
	const prefix = drawingPrefix(receipt);
	const listed = await trackerBuildCall(['list', '--kind', 'design', '--json']);
	const matches = z
		.array(child)
		.parse(JSON.parse(listed))
		.filter(
			(row) => row.project === 'harness' && isOpenItem(row) && matchesDrawingTitle(row.title, prefix)
		);
	return (
		matches.find((row) => row.id === receipt.item) ??
		matches.find((row) => row.status === 'in_progress') ??
		matches[0]
	);
}

async function resolveChild(receipt: LiveReceipt, title: string, mayCreate: boolean) {
	const listed = await trackerBuildCall([
		'list',
		'--parent',
		receipt.item,
		'--status',
		'all',
		'--json'
	]);
	const matching = z
		.array(child)
		.parse(JSON.parse(listed))
		.filter(
			(row) => row.parent === receipt.item && row.title === title && row.project === 'harness'
		);
	if (matching.length > 1) throw new ExpectedCliError('Multiple design children match this build.');
	if (matching[0]) return { item: matching[0], created: false };
	const existing = await findOpenDrawing(receipt);
	if (existing) return { item: existing, created: false };
	if (!mayCreate)
		throw new ExpectedCliError(
			'Design child creation is unresolved. Check the tracker before retrying.'
		);
	const notes = [receipt.designTier && 'design-tier: ' + receipt.designTier, receipt.goal]
		.filter(Boolean)
		.join('\n');
	const created = await trackerBuildCall([
		'add',
		title,
		'--kind',
		'design',
		'--parent',
		receipt.item,
		'--project',
		'harness',
		'--model',
		drawingModelSpec,
		'--notes',
		notes,
		'--json'
	]);
	const design = child.parse(JSON.parse(created));
	if (design.parent !== receipt.item || design.title !== title || design.project !== 'harness')
		throw new ExpectedCliError('Tracker returned a different design child.');
	return { item: design, created: true };
}
