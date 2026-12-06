// @harness-uid u_kw7hf3onif
import { z } from 'zod';
import { ExpectedCliError } from '../../../core/errors';
import { deliveryReviewKind } from '../../../utils/projects-sessions/trackerDeliveryReview';
import { resolveTrackerBuildDesignDecision } from '../build-design-input/resolveTrackerBuildDesignDecision';
import { trackerBuildCall } from './buildTracker';
import { checkPlanApproval } from './planApprovalGate';
import { readPlanReview } from './planReviewRecord';
import { publishedBuildPlan } from './publishedBuildPlan';
import { openDesignCommit, saveApprovedDesignFromReview } from './reviewApprovalDesignSave';
import type { DesignTrackerCall } from './designReviewPost.types';
import type {
	AdvanceReviewOptions,
	AdvanceReviewResult,
	ApprovedReviewNext
} from './reviewApprovalNext.types';

const reviewHeader = z.object({
	id: z.string(),
	title: z.string().optional(),
	project: z.string().nullish(),
	question: z.string().nullish()
});

interface VerifyContext {
	root: string;
	itemId: string;
	page: string;
	readItem: (id: string) => Promise<unknown>;
	expectedCommit?: string;
}

function pageFromTitle(title: string | undefined, kind: 'design' | 'plan') {
	const pattern = kind === 'design' ? /^Review design:\s*(.+)$/ : /^Review plan:\s*(.+)$/;
	const name = title ? pattern.exec(title.trim())?.[1]?.trim() : undefined;
	return name && name.length > 0 ? name : undefined;
}

const readTrackerJson = async (call: DesignTrackerCall, id: string): Promise<unknown> =>
	JSON.parse(await call(['show', id, '--json']));

export { saveApprovedDesignFromReview };

async function verifyApprovedDesign({
	root,
	itemId,
	page,
	readItem,
	expectedCommit
}: VerifyContext) {
	const decision = await resolveTrackerBuildDesignDecision(itemId, readItem);
	if (decision?.decision !== 'approved')
		throw new ExpectedCliError(
			`Design review ${itemId} for ${page} is not approved for the current pinned canvas.`
		);
	if (expectedCommit && decision.revision !== expectedCommit)
		throw new ExpectedCliError(
			`Design review ${itemId} is pinned to ${decision.revision}, not ${expectedCommit}.`
		);
	if (!(await openDesignCommit(root, decision.canvas, decision.revision)))
		throw new ExpectedCliError(
			`Design review ${itemId} references missing commit ${decision.revision}.`
		);
	return {
		kind: 'design' as const,
		item: itemId,
		page,
		commit: decision.revision,
		canvas: decision.canvas,
		nextCommand: ['plan', 'page', page] as const
	};
}

async function verifyApprovedPlan({ root, itemId, page, readItem, expectedCommit }: VerifyContext) {
	const plan = await publishedBuildPlan(root, page);
	if (!plan) throw new ExpectedCliError(`No current published plan was found for ${page}.`);
	const review = await readPlanReview(root, plan.folder);
	if (review?.item !== itemId)
		throw new ExpectedCliError(
			`Plan review ${itemId} does not match the current plan for ${page}.`
		);
	if (expectedCommit && review.commit !== expectedCommit)
		throw new ExpectedCliError(
			`Plan review ${itemId} is pinned to ${review.commit}, not ${expectedCommit}.`
		);
	await checkPlanApproval(root, plan, readItem);
	return {
		kind: 'plan' as const,
		item: itemId,
		page,
		commit: review.commit,
		folder: plan.folder,
		nextCommand: ['build', 'page', page] as const
	};
}

async function requireApprovedReview(
	root: string,
	itemId: string,
	options: Pick<AdvanceReviewOptions, 'call' | 'page' | 'expectedCommit'>
): Promise<ApprovedReviewNext> {
	const call = options.call ?? trackerBuildCall;
	const raw = await readTrackerJson(call, itemId);
	const parsed = reviewHeader.safeParse(raw);
	if (!parsed.success || (parsed.data.project && parsed.data.project !== 'harness'))
		throw new ExpectedCliError(`Item ${itemId} is not a Harness review item.`);
	const kind = deliveryReviewKind(parsed.data.question);
	if (!kind)
		throw new ExpectedCliError(`Item ${itemId} has no versioned design or plan review question.`);
	const page = options.page ?? pageFromTitle(parsed.data.title, kind);
	if (!page)
		throw new ExpectedCliError(`Could not determine page name from review item ${itemId}.`);
	const readItem = async (id: string) => (id === itemId ? raw : readTrackerJson(call, id));
	const ctx = { root, itemId, page, readItem, expectedCommit: options.expectedCommit };
	return kind === 'design' ? verifyApprovedDesign(ctx) : verifyApprovedPlan(ctx);
}

/** Return the next command only when a pinned Approve matches the current commit; null otherwise. */
export async function resolveApprovedReview(
	root: string,
	itemId: string,
	options: Pick<AdvanceReviewOptions, 'call' | 'page' | 'expectedCommit'> = {}
): Promise<ApprovedReviewNext | null> {
	return requireApprovedReview(root, itemId, options).catch(() => null);
}

/**
 * Verify `itemId` carries a pinned Approve for the current commit and start the next command
 * (`harness plan page` for design Approve; `harness build page` with no gate for plan Approve).
 */
export async function advanceApprovedReview(
	root: string,
	itemId: string,
	options: AdvanceReviewOptions = {}
): Promise<AdvanceReviewResult> {
	const next = await requireApprovedReview(root, itemId, options);
	if (next.kind === 'design') {
		const saved = await saveApprovedDesignFromReview(root, next.page, {
			item: next.item,
			canvas: next.canvas,
			revision: next.commit
		});
		const runPlan =
			options.runPlan ??
			(async (page: string) => {
				const { planTarget } = await import('./designPlanModes');
				return planTarget('page', page, { plan: true, mock: options.mock, target: options.target });
			});
		const result = await runPlan(next.page, {
			item: next.item,
			commit: next.commit,
			canvas: next.canvas,
			manifest: saved.manifest
		});
		return {
			status: 'started',
			kind: 'design',
			item: next.item,
			page: next.page,
			approvedCommit: next.commit,
			nextCommand: next.nextCommand,
			result
		};
	}
	const runBuild =
		options.runBuild ??
		(async (page: string) => {
			const { startLiveBuild } = await import('./liveBuild');
			return startLiveBuild('page', page, { target: options.target });
		});
	const result = await runBuild(next.page, {
		item: next.item,
		commit: next.commit,
		folder: next.folder
	});
	return {
		status: 'started',
		kind: 'plan',
		item: next.item,
		page: next.page,
		approvedCommit: next.commit,
		nextCommand: next.nextCommand,
		result
	};
}

/** True when `itemId` is a design/plan review item so `build continue` can advance it. */
export async function isDeliveryReviewItem(
	itemId: string,
	call: DesignTrackerCall = trackerBuildCall
): Promise<boolean> {
	try {
		const parsed = reviewHeader.safeParse(await readTrackerJson(call, itemId));
		return parsed.success && deliveryReviewKind(parsed.data.question) !== null;
	} catch {
		return false;
	}
}
