// @harness-uid u_kw7hf3onif
import { z } from 'zod';
import { pinnedDesignSource } from '../../../utils/projects-sessions/trackerDeliveryReview';
import { trackerBuildCall } from './buildTracker';
import { readPlanReview } from './planReviewRecord';
import { publishedBuildPlan } from './publishedBuildPlan';
import { advanceApprovedReview, resolveApprovedReview } from './reviewApprovalNext';
import type { DesignTrackerCall } from './designReviewPost.types';
import type {
	FollowPlanReceipt,
	FollowReviewOptions,
	FollowReviewOutcome,
	ReviewWaitAsk
} from './reviewApprovalNext.types';

const itemState = z.object({
	resolved: z.union([z.boolean(), z.number()]).optional(),
	needs_daniel: z.union([z.boolean(), z.number()]).optional(),
	answer: z.string().nullish()
});

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function isResolvedAnswer(raw: unknown) {
	const parsed = itemState.safeParse(raw);
	if (!parsed.success || !parsed.data.answer) return false;
	const resolved = parsed.data.resolved === true || parsed.data.resolved === 1;
	const waiting = parsed.data.needs_daniel === true || parsed.data.needs_daniel === 1;
	return resolved && !waiting;
}

async function waitForResolved(
	call: DesignTrackerCall,
	ask: ReviewWaitAsk,
	options: Pick<FollowReviewOptions, 'pollMs' | 'maxPolls' | 'waitForAnswer'>
) {
	if (options.waitForAnswer) {
		await options.waitForAnswer(ask);
		return;
	}
	const pollMs = options.pollMs ?? 2_000;
	const maxPolls = options.maxPolls ?? 1_800;
	for (let attempt = 0; attempt < maxPolls; attempt += 1) {
		const raw = JSON.parse(await call(['show', ask.item, '--json'])) as unknown;
		if (isResolvedAnswer(raw)) return;
		await sleep(pollMs);
	}
}

async function resolvePostedPlanAsk(
	root: string,
	page: string,
	planResult: unknown
): Promise<{ item: string; commit: string; question: string } | undefined> {
	const rec = (typeof planResult === 'object' && planResult ? planResult : {}) as FollowPlanReceipt;
	const folder = rec.folder ?? rec.imageFolder ?? (await publishedBuildPlan(root, page))?.folder;
	if (folder) {
		const saved = await readPlanReview(root, folder);
		if (saved) return { item: saved.item, commit: saved.commit, question: saved.question };
	}
	return typeof rec.review === 'object' && rec.commit
		? { item: rec.review.item, commit: rec.commit, question: rec.review.question }
		: undefined;
}

/** Follow an approved plan review directly into `harness build page` (no build gate). */
export async function followPlanReviewToBuild(
	root: string,
	page: string,
	ask: { item: string; commit: string; question: string },
	options: FollowReviewOptions = {}
): Promise<{
	status: 'started' | 'not-approved';
	commit: string;
	result?: unknown;
	reason?: string;
}> {
	const call = options.call ?? trackerBuildCall;
	await waitForResolved(call, { kind: 'plan', page, ...ask }, options);
	const approved = await resolveApprovedReview(root, ask.item, {
		call,
		page,
		expectedCommit: ask.commit
	});
	if (approved?.kind !== 'plan') {
		return {
			status: 'not-approved',
			commit: ask.commit,
			reason: `Plan review ${ask.item} is not approved for the current commit ${ask.commit}.`
		};
	}
	const started = await advanceApprovedReview(root, ask.item, {
		call,
		page,
		expectedCommit: ask.commit,
		mock: options.mock,
		target: options.target,
		runBuild: options.runBuild
	});
	return { status: 'started', commit: ask.commit, result: started.result };
}

type DesignToPlanStep =
	| { stop: FollowReviewOutcome }
	| {
			design: { item: string; commit: string; result: unknown };
			planned: Awaited<ReturnType<typeof advanceApprovedReview>>;
	  };

async function runDesignToPlan(
	root: string,
	page: string,
	options: FollowReviewOptions,
	call: DesignTrackerCall
): Promise<DesignToPlanStep> {
	const drawn = await options.runDesign!();
	const source = drawn.status === 'review' ? pinnedDesignSource(drawn.review?.design) : null;
	if (!drawn.review || !source) {
		const reason = drawn.review ? 'Design review has no pinned canvas commit.' : undefined;
		const design = { item: drawn.review?.item, result: drawn };
		return { stop: { status: 'blocked', page, stage: 'design', reason, design } };
	}
	const ask = {
		kind: 'design' as const,
		item: drawn.review.item,
		page,
		commit: source.commit,
		question: drawn.review.question
	};
	await waitForResolved(call, ask, options);
	const approved = await resolveApprovedReview(root, ask.item, {
		call,
		page,
		expectedCommit: source.commit
	});
	if (approved?.kind !== 'design') {
		const reason = `Design review ${ask.item} is not approved for the current commit ${source.commit}.`;
		return {
			stop: {
				status: 'not-approved',
				page,
				stage: 'design',
				reason,
				design: { item: ask.item, commit: source.commit, result: drawn }
			}
		};
	}
	const planned = await advanceApprovedReview(root, ask.item, {
		call,
		page,
		expectedCommit: source.commit,
		mock: options.mock,
		target: options.target,
		runPlan: options.runPlan
	});
	return { design: { item: ask.item, commit: source.commit, result: drawn }, planned };
}

/**
 * Run design -> pinned design Approve -> plan -> pinned plan Approve -> build (no gate) with no
 * typed command between stages.
 */
export async function followApprovedReviews(
	root: string,
	page: string,
	options: FollowReviewOptions
): Promise<FollowReviewOutcome> {
	const call = options.call ?? trackerBuildCall;
	if (!options.runDesign) {
		return {
			status: 'blocked',
			page,
			stage: 'design',
			reason: 'Missing design runner.',
			design: { result: undefined }
		};
	}
	const first = await runDesignToPlan(root, page, options, call);
	if ('stop' in first) return first.stop;
	const planAsk = await resolvePostedPlanAsk(root, page, first.planned.result);
	if (!planAsk) {
		return {
			status: 'blocked',
			page,
			stage: 'plan',
			reason: 'Plan did not post a review record.',
			design: first.design,
			plan: { result: first.planned.result }
		};
	}
	const built = await followPlanReviewToBuild(root, page, planAsk, options);
	const plan = { item: planAsk.item, commit: planAsk.commit, result: first.planned.result };
	if (built.status !== 'started')
		return {
			status: 'not-approved',
			page,
			stage: 'plan',
			reason: built.reason,
			design: first.design,
			plan
		};
	return {
		status: 'complete',
		page,
		design: first.design,
		plan,
		build: { commit: built.commit, result: built.result }
	};
}
