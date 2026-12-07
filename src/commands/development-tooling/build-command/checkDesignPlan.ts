// @harness-uid u_kw7hf3onif
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { ExpectedCliError } from '../../../core/errors';
import { placeholderTextFault } from './artboardPlaceholders';
import { sharedCropFault } from './sharedPartCrop';
import { partPictureFault } from './partPictureFault';
import { duplicatePictureFault } from './duplicatePartPicture';
import { layoutPlanFault } from './layoutPlanFault';
import { modulePlanFault } from './modulePlanFault';
import { partsSheetReviewFault } from './partsSheetReview';
import { planDesignRulesFault } from './planDesignRulesFault';
import { planForbiddenTermsFault } from './planForbiddenTerms';
import { sharedPlanFault } from './sharedPlanFault';
import type { CheckInput, Visual } from './checkDesignPlan.types';
import type { Elements } from './designCropCandidates.types';
function planStagePhase(stage: string): 'data' | 'main' | 'shared' | undefined {
	if (stage === 'data' || /^data-(?:part|match)-\d+$/.test(stage)) return 'data';
	if (stage === 'main' || /^main-part-\d+$/.test(stage)) return 'main';
	if (stage === 'shared' || /^shared-part-\d+$/.test(stage)) return 'shared';
	return undefined;
}
function stepOrder(plan: CheckInput) {
	const order: string[] = [];
	for (const step of plan.generation.steps) {
		const phase = planStagePhase(step.stage);
		if (phase && order.at(-1) !== phase) order.push(phase);
	}
	if (order.join(',') !== 'data,main,shared')
		throw new ExpectedCliError('Incomplete model-step receipts.');
}
async function readBack(run: string, tableText: string, rows: string[]) {
	const saved = await readFile(join(run, 'plan.txt'), 'utf8');
	if (
		saved !== tableText + '\n' ||
		!saved.includes('Non-visual modules') ||
		rows.some((file) => !saved.includes('/' + file + ')'))
	)
		throw new ExpectedCliError('Final table failed readback.');
}
function plannedRowFiles(plan: CheckInput) {
	const layouts = plan.layout ?? [];
	return [
		...(plan.main[0] ? [plan.main[0].image] : []),
		...layouts.map((l) => l.image),
		...plan.main.slice(1).map((p) => p.image),
		...plan.shared.map((p) => p.image)
	];
}
function checkPlanPolicies(plan: CheckInput, visual: Visual[]) {
	if (plan.shared.some((p) => (p.decision === 'new') !== !p.designMatch))
		throw new ExpectedCliError('Invalid design library decision.');
	const planFault =
		layoutPlanFault(plan, visual) ?? modulePlanFault(plan) ?? planForbiddenTermsFault(plan);
	if (planFault) throw new ExpectedCliError(planFault);
}
export async function checkDesignPlan(
	run: string,
	plan: CheckInput,
	tableText: string,
	visual: Visual[]
) {
	stepOrder(plan);
	const primary = plan.pictures[0];
	const rows = plannedRowFiles(plan);
	if (
		!primary ||
		rows.some((r) => !r) ||
		rows.length !== plan.pictures.length ||
		new Set(rows).size !== rows.length
	)
		throw new ExpectedCliError('A visual row lacks a unique picture.');
	await verifyPictures(run, plan, rows);
	if (visual.length !== rows.length || plan.pictures.some((p, i) => !verifiedCrop(visual[i], p)))
		throw new ExpectedCliError('Missing or rejected crop content verdict.');
	await checkPartCrops(run, plan, visual);
	checkPlanPolicies(plan, visual);
	await readBack(run, tableText, rows);
	const total = plan.generation.steps.reduce((sum, s) => sum + s.costUsd, 0);
	if (total !== plan.generation.costUsd)
		throw new ExpectedCliError('Provider cost accounting mismatch.');
	return {
		passed: true,
		visual,
		pictures: rows.length,
		layout: (plan.layout ?? []).length,
		main: plan.main.length,
		shared: plan.shared.length,
		behaviors: plan.data.length,
		chargedAttempts: plan.generation.steps.length
	};
}

/**
 * Refuses a part whose picture cuts through it or a neighbour, or is not the box of its elements, and
 * a shared part pictured by more than one instance. The page itself holds everything and has no pick.
 */
async function checkPartCrops(run: string, plan: CheckInput, visual: Visual[]) {
	const elements: Elements = JSON.parse(await readFile(join(run, 'elements.json'), 'utf8'));
	const artboardHtml = await readFile(join(run, 'artboard-0.html'), 'utf8').catch(() => undefined);
	const placeholderFault = placeholderTextFault(elements, artboardHtml);
	if (placeholderFault) throw new ExpectedCliError(placeholderFault);
	const shared = new Set(plan.shared.map((p) => p.image));
	const board = plan.pictures[0];
	for (const [i, p] of plan.pictures.entries()) {
		const { elementIds: ids = [], separate, backdrop } = visual[i];
		if (backdrop) continue;
		const part = { ...p, ids, separate };
		const many = shared.has(p.file) ? sharedCropFault(part, board, elements) : undefined;
		const fault = many ?? partPictureFault(elements, part, board);
		if (fault) throw new ExpectedCliError(fault);
	}
	await checkFinalPlanFaults(run, plan, elements, visual);
}
async function checkFinalPlanFaults(
	run: string,
	plan: CheckInput,
	elements: Elements,
	visual: Visual[]
) {
	const finalFault =
		sharedPlanFault(plan, elements, visual) ??
		duplicatePictureFault(plan, elements, visual) ??
		planDesignRulesFault(elements) ??
		(await partsSheetReviewFault(run, plan));
	if (finalFault) throw new ExpectedCliError(finalFault);
}
async function verifyPictures(run: string, plan: CheckInput, rows: string[]) {
	const primary = plan.pictures[0];
	const layoutBounds = new Map((plan.layout ?? []).map((l) => [l.image, l.viewport]));
	for (const p of plan.pictures) {
		const bytes = await readFile(join(run, p.file));
		const bounds = layoutBounds.get(p.file) ?? primary;
		if (!validPicture(p, bounds, bytes, rows))
			throw new ExpectedCliError('Invalid final crop ' + p.file);
	}
}
function validPicture(
	p: CheckInput['pictures'][number],
	bounds: { width: number; height: number },
	bytes: Buffer,
	rows: string[]
) {
	return !(
		!rows.includes(p.file) ||
		p.x < 0 ||
		p.y < 0 ||
		p.x + p.width > bounds.width ||
		p.y + p.height > bounds.height ||
		bytes.readUInt32BE(16) !== p.width ||
		bytes.readUInt32BE(20) !== p.height ||
		createHash('sha256').update(bytes).digest('hex') !== p.sha256
	);
}

function verifiedCrop(v: Visual, p: CheckInput['pictures'][number]) {
	return (
		v.image === p.file &&
		v.name === p.name &&
		v.sha256 === p.sha256 &&
		['OK', 'fixed'].includes(v.verdict) &&
		Boolean(v.model && v.reason)
	);
}
