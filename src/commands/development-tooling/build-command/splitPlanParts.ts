// @harness-uid u_kw7hf3onif
import { rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
	attachControlSizeVariants,
	mergeControlVariants,
	unmappedControlNeeds
} from './controlVariants';
import { elementBoxes } from './designCropCandidates';
import { cropCuts } from './designCropFacts';
import { hasVisibleDetail } from './designCropSheet';
import { separateMainAndSharedParts } from './mainSharedHygiene';
import { normalizeChatMessageBubbles } from './messageBubbleRole';
import { normalizeSegmentedControls } from './segmentedControlRole';
import { replaceCrop, type DesignPicture } from './designPlanPictures';
import { coveredInside, heldElements, oversizedPart, plannedAlike } from './oversizedParts';
import { paddedCropBoxes } from './paddedCropBoxes';
import { partPictureFinding } from './partPictureFault';
import { dropRepeatedInstanceUnions, dropSingleUseNestedWrappers } from './repeatedInstanceUnion';
import { reviewDesignCrops } from './reviewDesignCrops';
import { sharedCropFault } from './sharedPartCrop';
import {
	applySharedLibraryMatches,
	dropOpaqueEmbeddedParts,
	dropPlainTextSharedParts
} from './sharedPartFilters';
import { collapseSingleUseLibraryWrappers } from './singleUseLibraryWrapper';
import { mergeStatusBadgeVariants } from './statusBadgeVariants';
import { syncReviewPictures } from './syncPlanPictures';
import type { Context } from './reviewDesignCrops.types';
import type { ChildNeed } from './oversizedParts.types';
import type { Piece, PlanSections, Review, SplitReceipt, Splitting } from './splitPlanParts.types';

/** Cuts and checks a picture for every planned part, then merges control size variants and splits oversized parts. */
export async function reviewPlanParts(context: Context, stages: PlanSections) {
	const name = context.session.input.name;
	const { sections } = stages.main;
	const { components } = stages.shared;
	const review = await reviewDesignCrops(context, [
		{ name, description: 'The entire primary page', file: context.board.file },
		...sections.map((x, i) => ({ ...x, file: 'main-' + i + '.png' })),
		...components.map((x, i) => ({ ...x, file: 'shared-' + i + '.png' }))
	]);
	const removeFiles = async (files: string[]) => {
		for (const file of files) await rm(join(context.session.run, file), { force: true });
	};
	const cleanShared = async () => {
		const sep = separateMainAndSharedParts(context.elements, stages, review, name);
		for (const mv of sep.renameFiles)
			await rename(join(context.session.run, mv.from), join(context.session.run, mv.to));
		await removeFiles(sep.removeFiles);
		await removeFiles(dropOpaqueEmbeddedParts(context.elements, stages, review, name));
		await removeFiles(dropPlainTextSharedParts(context.elements, stages, review, name));
		await removeFiles(mergeControlVariants(context.elements, stages, review));
		await removeFiles(normalizeSegmentedControls(context.elements, stages, review, context.sharedLibrary ?? []));
		await removeFiles(mergeStatusBadgeVariants(context.elements, stages, review));
		await removeFiles(dropRepeatedInstanceUnions(context.elements, stages, review, name));
		await removeFiles(dropSingleUseNestedWrappers(context.elements, stages, review));
		await removeFiles(syncReviewPictures(stages, review));
	};
	await cleanShared();
	await splitOversizedParts(context, stages, review);
	await cleanShared();
	attachControlSizeVariants(context.elements, stages, review, {
		pageName: name,
		layouts: context.layouts
	});
	normalizeChatMessageBubbles(context.elements, stages, review, context.sharedLibrary ?? []);
	applySharedLibraryMatches(context.elements, stages, review, context.sharedLibrary ?? []);
	await removeFiles(
		collapseSingleUseLibraryWrappers(context.elements, stages, review, {
			pageName: name,
			catalog: context.sharedLibrary ?? []
		})
	);
	await removeFiles(syncReviewPictures(stages, review));
	return review;
}
/**
 * Adds to the plan the children of every oversized section and shared part, each cut by code from
 * one design element, so no model is asked and a recorded run replays unchanged. The parent stays
 * and composes them.
 */
async function splitOversizedParts(context: Context, stages: PlanSections, review: Review) {
	const { components } = stages.shared;
	const ids = new Map(review.visual.map((v) => [v.name, v.elementIds]));
	const planned: Piece[] = [
		...components.map((part) => ({ ...part, ids: ids.get(part.name)!, shared: true })),
		...stages.main.sections.map(({ name }) => ({
			name,
			ids: ids.get(name)!,
			usedBy: [],
			shared: false
		}))
	];
	const split: Splitting = { context, components, review, planned, receipts: [] };
	const size = (part: Piece) => heldElements(context.elements, part.ids).length;
	// The smallest first: a larger part around it then finds its children already planned.
	for (const part of [...planned].sort((a, b) => size(a) - size(b))) await splitPart(split, part);
	const missing = unmappedControlNeeds(context.elements, stages, review, {
		pageName: context.session.input.name,
		layouts: context.layouts
	});
	for (const { parent, need } of missing) await cutChild(split, parent, need);
	const file = join(context.session.run, 'split-parts.json');
	await writeFile(file, JSON.stringify(split.receipts, null, 2) + '\n');
}
async function splitPart(split: Splitting, part: Piece) {
	const { elements } = split.context;
	const oversize = oversizedPart(elements, part.ids);
	if (!oversize) return;
	const receipt: SplitReceipt = {
		parent: part.name,
		reason: oversize.reason,
		children: [],
		reused: [],
		unsplit: []
	};
	for (const need of oversize.needs) {
		const others = split.planned.filter((other) => other.name !== part.name);
		if (coveredInside(elements, need, part, others)) continue;
		const alike = plannedAlike(
			elements,
			need,
			others.filter((other) => other.shared)
		);
		if (alike) {
			if (!alike.usedBy.includes(part.name)) alike.usedBy.push(part.name);
			receipt.reused.push(alike.name);
			continue;
		}
		const child = await cutChild(split, part.name, need);
		if (!child) {
			receipt.unsplit.push(need.kind);
			continue;
		}
		receipt.children.push(child.name);
		await splitPart(split, child);
	}
	if (receipt.children.length + receipt.reused.length + receipt.unsplit.length)
		split.receipts.push(receipt);
}
function freeName(pictures: Review['pictures'], wanted: string) {
	const taken = new Set(pictures.map((p) => p.name.toLowerCase()));
	let name = wanted;
	for (let n = 2; taken.has(name.toLowerCase()); n++) name = wanted + ' ' + n;
	return name;
}
function describe(context: Context, parent: string, kind: string, id: string) {
	if (kind === 'row' || kind === 'card')
		return (
			`One ${kind} of the repeated group in ` +
			parent +
			`, which keeps the frame and composes the ${kind}s.`
		);
	const element = context.elements.find((e) => e.id === id)!;
	const words = element.text || element.label;
	return 'The ' + kind + ' inside ' + parent + (words ? ', reading "' + words + '".' : '.');
}
/** Whether code can stand behind a crop with no reviewer: one the plan check accepts, whole, not blank, not twice. */
async function sound(split: Splitting, picture: DesignPicture, id: string) {
	const { page, elements, board } = split.context;
	const { x, y, width, height, name } = picture;
	const part = { x, y, width, height, name, ids: [id], separate: false };
	const twin = split.review.pictures.some(
		(p) =>
			p.file.startsWith('shared-') &&
			[p.x, p.y, p.width, p.height].join() === [x, y, width, height].join()
	);
	return (
		!twin &&
		(await hasVisibleDetail(page, picture)) &&
		!cropCuts(elements, elementBoxes(elements, [id])).length &&
		!sharedCropFault(part, board, elements) &&
		!partPictureFinding(elements, part, board)
	);
}
function freeFile(pictures: Review['pictures']) {
	const taken = new Set(pictures.map((p) => p.file));
	let n = 0;
	while (taken.has('shared-' + n + '.png')) n++;
	return 'shared-' + n + '.png';
}
/** Plans one child under its parent, pictured by the first of its instances that cuts clean. */
async function cutChild(split: Splitting, parent: string, need: ChildNeed) {
	const { page, elements, board, session } = split.context;
	const name = freeName(split.review.pictures, parent + ' ' + need.kind);
	const file = freeFile(split.review.pictures);
	for (const id of need.instances) {
		const boxes = paddedCropBoxes(elements, elementBoxes(elements, [id]), board);
		const picture = await replaceCrop(page, board, { name, file, boxes }, session.run);
		if (!(await sound(split, picture, id))) continue;
		const description = describe(split.context, parent, need.kind, id);
		const usedBy = [parent];
		split.components.push({ name, description, usedBy, decision: 'new', library: '' });
		split.review.pictures.push(picture);
		split.review.visual.push(codeReceipt(parent, picture, id));
		const child = { name, ids: [id], usedBy, shared: true };
		split.planned.push(child);
		return child;
	}
	await rm(join(session.run, file), { force: true });
	return undefined;
}
function codeReceipt(parent: string, picture: DesignPicture, id: string): Review['visual'][number] {
	return {
		name: picture.name,
		image: picture.file,
		elementIds: [id],
		separate: false,
		verdict: 'OK',
		problem: 'none',
		reason: 'Cut by code from one design element to split ' + parent + '; whole and not blank.',
		model: 'code',
		sha256: picture.sha256,
		priorFailures: [],
		retries: []
	};
}
