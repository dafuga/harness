// @harness-uid u_kw7hf3onif
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { ExpectedCliError } from '../../../core/errors';
import { trackerAttachmentLimits as limits } from '../../../utils/projects-sessions/trackerAttachmentLimits';
import { resolveTitledItem, trackerBuildCall } from './buildTracker';
import { pushPlanRef } from './designPlanArtboard';
import { planNewColourRoles } from './planReviewColours';
import {
	planMarksDigest,
	planPublication,
	planReviewQuestion,
	writePlanReview
} from './planReviewRecord';
import { renderPartsSheet } from './planReviewSheet';
import { partsSheetImage, planReviewEntries, planReviewTable } from './planReviewTable';
import { planReviewThumbnail } from './planReviewThumbnail';
import type { PlanReviewOptions, PostedPlan } from './planReviewPost.types';
import type { PlanColourRoles } from './planReviewTable.types';

const choices = [
	'--option',
	'Approve=Build the page from this plan',
	'--option',
	'Request changes=Plan the page again with your notes',
	'--recommend',
	'1'
];

/**
 * Post a published plan for review: Chief of Staff receives `Review the plan (<version>)?` on the
 * page's "Review plan" item, with the combined parts sheet as the first image plus the table and
 * each crop thumbnail. The run's `review.json` names that ask, so the build can find its answer.
 */
export async function postPlanReview(root: string, plan: PostedPlan, options: PlanReviewOptions) {
	const call = options.call ?? trackerBuildCall;
	const commit = await planPublication(root, plan.folder);
	if (!commit) throw new ExpectedCliError('The plan has no publication.json to pin its review to.');
	await pushPlanRef(root, commit);
	const readColours = options.readColourRoles ?? planNewColourRoles;
	const colourRoles = await readColours(root, plan, options.target);
	const doc = await writeReviewDocument(root, plan, options, colourRoles);
	const item = options.item
		? { id: options.item }
		: await resolveTitledItem(`Review plan: ${plan.name}`, call, { later: true });
	const marks = await planMarksDigest(root, plan.folder);
	const question = planReviewQuestion(commit, marks);
	await call(['flag', item.id, question, ...choices, '--force', '--doc', doc]);
	await writePlanReview(root, plan.folder, {
		schemaVersion: 1,
		item: item.id,
		question,
		commit,
		marks
	});
	return { item: item.id, question, text: `Plan review posted on ${item.id}: ${question}` };
}

/** The parts sheet, table and thumbnails, side by side outside the plan run, as `--doc` reads them. */
async function writeReviewDocument(
	root: string,
	plan: PostedPlan,
	options: PlanReviewOptions,
	colourRoles?: PlanColourRoles
) {
	const entries = planReviewEntries(plan, options.marks);
	if (!entries.length)
		throw new ExpectedCliError('Cannot post a plan review gate without a parts sheet.');
	const table = planReviewTable(plan, options.marks, colourRoles);
	const out = join(
		root,
		'.cache/harness/plan-review',
		encodeURIComponent(plan.name),
		basename(plan.folder)
	);
	await rm(out, { recursive: true, force: true });
	await mkdir(out, { recursive: true });
	const rawCrops = await readCrops(root, plan.folder, table.images);
	const room = limits.documentBytes - Buffer.byteLength(table.markdown) - 1_000;
	const sheet = buildFittedSheet(plan.name, entries, rawCrops, room);
	if (!sheet) throw new ExpectedCliError('Cannot post a plan review gate without a parts sheet.');
	await writeFile(join(out, partsSheetImage), sheet);
	await writeFile(join(root, plan.folder, partsSheetImage), sheet).catch(() => undefined);
	const crops = table.images.filter((image) => image !== partsSheetImage);
	const remaining = Math.max(0, room - addressChars(sheet));
	const each = Math.min(limits.imageChars, Math.floor(remaining / Math.max(1, crops.length)));
	for (const image of crops) {
		const bytes = rawCrops.get(image);
		const small = bytes && fitted(bytes, each);
		if (small) await writeFile(join(out, image), small);
	}
	const doc = join(out, 'plan-review.md');
	await writeFile(doc, table.markdown);
	return doc;
}

async function readCrops(root: string, folder: string, images: readonly string[]) {
	const map = new Map<string, Buffer>();
	for (const image of images) {
		if (image === partsSheetImage) continue;
		const bytes = await readFile(join(root, folder, image)).catch(() => undefined);
		if (bytes) map.set(image, bytes);
	}
	return map;
}

function buildFittedSheet(
	planName: string,
	entries: ReturnType<typeof planReviewEntries>,
	rawCrops: Map<string, Buffer>,
	room: number
) {
	const raw = renderPartsSheet(
		planName,
		entries.map((entry) => ({
			name: entry.part.name,
			group: entry.group,
			action: entry.action,
			crop: entry.image ? rawCrops.get(entry.image) : undefined
		}))
	);
	if (!raw) return undefined;
	const cap = Math.min(limits.imageChars, room);
	return fittedSheet(raw, cap);
}

/** Characters a PNG takes as a data address. */
const addressChars = (png: Buffer) => Math.ceil(png.length / 3) * 4 + 30;

/** Fit the parts sheet into `chars`, keeping full resolution when possible and gently scaling down if needed. */
function fittedSheet(png: Buffer, chars: number) {
	if (addressChars(png) <= chars) return png;
	try {
		const width = png.readUInt32BE(16);
		const height = png.readUInt32BE(20);
		for (const factor of [0.85, 0.7, 0.55, 0.4, 0.3, 0.2]) {
			const small = planReviewThumbnail(
				png,
				Math.max(120, Math.round(width * factor)),
				Math.max(120, Math.round(height * factor))
			);
			if (addressChars(small) <= chars) return small;
		}
		return undefined;
	} catch {
		return undefined;
	}
}

/**
 * A thumbnail whose data address fits `chars`, halved until it does. A crop this reader cannot
 * decode goes as it is when it fits; otherwise it is left out and the table still names it.
 */
function fitted(png: Buffer, chars: number) {
	try {
		for (let width = 240, height = 160; width >= 30; width /= 2, height /= 2) {
			const small = planReviewThumbnail(png, width, height);
			if (addressChars(small) <= chars) return small;
		}
		return undefined;
	} catch {
		return addressChars(png) <= chars ? png : undefined;
	}
}
