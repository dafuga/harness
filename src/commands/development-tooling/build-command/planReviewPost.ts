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
import { planReviewTable } from './planReviewTable';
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
 * page's "Review plan" item, with the table and each crop as a small picture. The run's
 * `review.json` names that ask, so the build can find its answer.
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

/** The table and its thumbnails, side by side outside the plan run, as `--doc` reads them. */
async function writeReviewDocument(
	root: string,
	plan: PostedPlan,
	options: PlanReviewOptions,
	colourRoles?: PlanColourRoles
) {
	const table = planReviewTable(plan, options.marks, colourRoles);
	const out = join(
		root,
		'.cache/harness/plan-review',
		encodeURIComponent(plan.name),
		basename(plan.folder)
	);
	await rm(out, { recursive: true, force: true });
	await mkdir(out, { recursive: true });
	// Every picture shares what the document leaves after its text, so none is dropped for room.
	const room = limits.documentBytes - Buffer.byteLength(table.markdown) - 1_000;
	const each = Math.min(limits.imageChars, Math.floor(room / Math.max(1, table.images.length)));
	for (const image of table.images) {
		const bytes = await readFile(join(root, plan.folder, image)).catch(() => undefined);
		const small = bytes && fitted(bytes, each);
		if (small) await writeFile(join(out, image), small);
	}
	const doc = join(out, 'plan-review.md');
	await writeFile(doc, table.markdown);
	return doc;
}

/** Characters a PNG takes as a data address. */
const addressChars = (png: Buffer) => Math.ceil(png.length / 3) * 4 + 30;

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
