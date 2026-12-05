// @harness-uid u_kw7hf3onif
import { ExpectedCliError } from '../../../core/errors';
import { generateDesignPlan } from './generateDesignPlan';
import { formatDesignOnlyPlan } from './designOnlyPlan';
import { approvedBuildDesign } from './approvedBuildDesign';
import { readPageDesign, savePageDesign } from './pageDesignManifest';
import { markPlanRun } from './componentRegistryLive';
import { publishedBuildPlan } from './publishedBuildPlan';
import { postPlanReview } from './planReviewPost';
import { planMarksDigest, planPublication, readPlanReview } from './planReviewRecord';
import type { PlanMarks } from './componentRegistry.types';
import type { PostedPlan } from './planReviewPost.types';
import type { BuildKind, BuildOptions } from './buildStages.types';

function checkPlanInput(options: BuildOptions) {
	if (options.mock || process.env.HARNESS_BUILD_MOCK === '1')
		throw new ExpectedCliError('Design planning needs a live model. Mock mode made no model call.');
	if ([options.goal, options.from, options.designTier, options.video].some(Boolean))
		throw new ExpectedCliError('Planning accepts only the target name as input.');
}

export async function planTarget(kind: BuildKind, name: string, options: BuildOptions) {
	checkPlanInput(options);
	if (options.sharedOnly) return markPublishedPlan(name, options);
	const budget = Number(options.budgetUsd ?? 5);
	if (!Number.isFinite(budget) || budget <= 0)
		throw new ExpectedCliError('Plan budget must be positive.');
	const detailed = [options.verbose, options.json].some(Boolean);
	const root = process.cwd();
	const plan = await generateDesignPlan(name, root, { budget, kind, verbose: detailed });
	const run = { ...plan, folder: plan.imageFolder };
	const shared = await sharedMarks(root, run, options.target);
	const review = await planReview(root, run, shared?.marks);
	if (detailed)
		return { ...plan, ...(shared && { sharedComponents: shared.marks ?? shared.text }), review };
	return [formatDesignOnlyPlan(plan), shared?.text, review].filter(Boolean).join('\n\n');
}

/** The plan is paid for and saved: a review that cannot be posted leaves it unposted, with why. */
const planReview = (root: string, plan: PostedPlan, marks: PlanMarks | undefined) =>
	postPlanReview(root, plan, { marks }).then(
		(posted) => posted.text,
		(error: unknown) =>
			`Plan review not posted: ${(error instanceof Error ? error.message : String(error)).split('\n')[0]}`
	);

/** A plan whose review is missing, or older than its publication or marks, is posted again. */
async function reviewAgain(root: string, plan: PostedPlan, marks: PlanMarks) {
	const review = await readPlanReview(root, plan.folder);
	const commit = await planPublication(root, plan.folder);
	const digest = await planMarksDigest(root, plan.folder);
	if (review && review.commit === commit && review.marks === digest)
		return `Plan review already posted on ${review.item}: ${review.question}`;
	return planReview(root, plan, marks);
}

/** The plan is paid for and saved: a list that cannot be reached leaves it unmarked, with why. */
const sharedMarks = (...given: Parameters<typeof markPlanRun>) =>
	markPlanRun(...given).catch((error: unknown) => ({
		text: `Shared components not marked: ${error instanceof Error ? error.message : String(error)}`,
		marks: undefined
	}));

/** `--shared-only`: mark the newest published plan against the list, with no model call. */
async function markPublishedPlan(name: string, options: BuildOptions) {
	const root = process.cwd();
	const plan = await publishedBuildPlan(root, name);
	if (!plan)
		throw new ExpectedCliError(`${name} has no published plan. Run harness plan page first.`);
	const shared = await markPlanRun(root, plan, options.target);
	if (!shared) throw new ExpectedCliError('harness.build.json names no registry branch.');
	const review = await reviewAgain(root, plan, shared.marks);
	return options.json ? shared.marks : shared.text + '\n\n' + review;
}
async function reviewedDesign(kind: BuildKind, name: string) {
	const root = process.cwd(),
		approved = await approvedBuildDesign(kind, name, root);
	if (approved) return savePageDesign(root, name, approved.design, kind);
	try {
		const { tree, ...saved } = await readPageDesign(root, name, kind);
		if (tree.revision !== saved.revision)
			throw new ExpectedCliError('Approved design revision changed.');
		return saved;
	} catch (e) {
		if (e instanceof ExpectedCliError && e.message.includes('ENOENT')) return undefined;
		throw e;
	}
}
export async function designTarget(kind: BuildKind, name: string, options: BuildOptions) {
	const design = await reviewedDesign(kind, name);
	if (!design) return undefined;
	if (options.json || options.verbose)
		return { mode: 'design', status: 'approved', generation: 'skipped', costUsd: 0, ...design };
	return [
		name + ' — approved design',
		'Artboard | Picture',
		'--- | ---',
		...design.artboards.map((a) => a.name + ' | ' + a.path),
		'Saved manifest ' + design.manifest
	].join('\n');
}
