// @harness-uid u_kw7hf3onif
import { z } from 'zod';
import { ExpectedCliError } from '../../../core/errors';
import { trackerBuildCall } from './buildTracker';
import { buildBranch, writeLiveReceipt } from './liveReceipt';
import type { LiveReceipt } from './liveReceipt.types';

const child = z.object({
	id: z.string(),
	parent: z.string().nullable(),
	title: z.string(),
	project: z.string().nullable()
});
const route = z.object({
	item_id: z.string(),
	task_type: z.literal('design'),
	model: z.string().min(1),
	cli: z.string().min(1),
	effort: z.string().min(1)
});

/** Only the caller that reserved child creation may create it. Retries recover its identity from Tracker. */
export async function routeBuildDesign(receipt: LiveReceipt, commit: string) {
	const title = `Designs for ${receipt.kind} ${receipt.name} [build ${receipt.item}]`;
	const mayCreate = receipt.status === 'awaiting-design';
	if (mayCreate) {
		receipt.status = 'routing-design';
		commit = await writeLiveReceipt(receipt, commit);
	}
	const design = await resolveChild(receipt, title, mayCreate);
	buildBranch(design.id);
	await trackerBuildCall(['unlaunch', design.id, '--never']);
	const pick = route.parse(JSON.parse(await trackerBuildCall(['pick', design.id, '--json'])));
	if (pick.item_id !== design.id)
		throw new ExpectedCliError('The launcher selected a different design item.');
	receipt.designRoute = { item: design.id, model: pick.model, cli: pick.cli, effort: pick.effort };
	receipt.status = 'design-routed';
	await writeLiveReceipt(receipt, commit);
	return receipt;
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
	let design = matching[0];
	if (!design) {
		if (!mayCreate)
			throw new ExpectedCliError(
				'Design child creation is unresolved. Check the tracker before retrying.'
			);
		const notes = [
			receipt.designTier && 'design-tier: ' + receipt.designTier,
			receipt.goal,
			'Never publish claude.ai artifact pages, Claude Docs, Project Reports, or any external page, and never open tabs in Daniel’s browser. Keep all design output in the repository.'
		]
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
			'--notes',
			notes,
			'--later',
			'--json'
		]);
		design = child.parse(JSON.parse(created));
	}
	if (design.parent !== receipt.item || design.title !== title || design.project !== 'harness')
		throw new ExpectedCliError('Tracker returned a different design child.');
	return design;
}
