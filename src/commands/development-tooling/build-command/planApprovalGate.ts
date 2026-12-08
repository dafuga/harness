// @harness-uid u_kw7hf3onif
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { GitAdapter } from '../../../adapters/git-source-history/GitAdapter';
import { ExpectedCliError } from '../../../core/errors';
import { resolveTrackerPlanDecision } from '../build-design-input/resolveTrackerPlanDecision';
import type { PlanTrackerReader } from '../build-design-input/resolveTrackerPlanDecision.types';
import { trackerBuildCall } from './buildTracker';
import type { GatedPlan } from './planApprovalGate.types';
import { planMarksDigest, planReviewQuestion, readPlanReview } from './planReviewRecord';
import { attachLocalTrackerPlanHistory, unreadPlanHistory } from './readLocalTrackerPlanHistory';

const readTracker = async (id: string) => {
	const parsed = JSON.parse(await trackerBuildCall(['show', id, '--json'])) as unknown;
	if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return parsed;
	return attachLocalTrackerPlanHistory(parsed as Record<string, unknown>);
};

/**
 * Refuse to build from a plan that was never reviewed, whose design or files changed since the
 * review, or whose review Daniel (or Chief of Staff, by the pilot rule) has not approved. When
 * the approval can only be in a local history that could not be read, the refusal says that.
 */
export async function checkPlanApproval(
	root: string,
	plan: GatedPlan,
	readTrackerItem: PlanTrackerReader = readTracker
) {
	const review = await readPlanReview(root, plan.folder);
	const again = `Run harness plan page ${plan.name}`;
	if (!review)
		throw new ExpectedCliError(
			`The plan of ${plan.name} was never sent for review. ${again} --shared-only to post it.`
		);
	if ((await savedDesignRevision(root, plan.name)) !== plan.designRevision)
		throw new ExpectedCliError(
			`The design of ${plan.name} changed since this plan was made. ${again}.`
		);
	const changed = await changedPlanFiles(root, plan.folder, review.commit);
	if (changed.length)
		throw new ExpectedCliError(
			`The plan of ${plan.name} changed since review (${changed[0]}). ${again}.`
		);
	if ((await planMarksDigest(root, plan.folder)) !== review.marks)
		throw new ExpectedCliError(
			`The plan's shared-component marks changed since review. ${again} --shared-only.`
		);
	if (review.question !== planReviewQuestion(review.commit, review.marks))
		throw new ExpectedCliError(
			`The review record of ${plan.name} does not match its plan. ${again}.`
		);
	const record = await readTrackerItem(review.item);
	const decision = await resolveTrackerPlanDecision(
		review.item,
		review.question,
		plan.name,
		() => record
	);
	const unread = decision ? undefined : unreadPlanHistory(record);
	if (unread)
		throw new ExpectedCliError(
			`The approval history of ${review.item} could not be read (${unread}), so the plan of ${plan.name} was not checked. Run the command again.`
		);
	if (!decision)
		throw new ExpectedCliError(
			`The plan of ${plan.name} is not approved: answer Approve to "${review.question}" on ${review.item}.`
		);
}

async function savedDesignRevision(root: string, name: string) {
	const path = join(root, 'designs/pages', encodeURIComponent(name) + '.json');
	const text = await readFile(path, 'utf8').catch(() => '{}');
	return (JSON.parse(text) as { revision?: unknown }).revision;
}

/**
 * Files the reviewed commit holds in the run folder that HEAD or the working tree no longer
 * hold as they were. Files added later (marks, the review record, the build's notes) are not
 * the plan Daniel saw, so they are not compared; the marks are checked by their digest.
 */
async function changedPlanFiles(root: string, folder: string, commit: string) {
	const git = new GitAdapter(root);
	const ref = `refs/harness/build-plans/${commit}`;
	let listed = await git.attempt(['ls-tree', '-r', commit, '--', folder]);
	if (listed === undefined) {
		await git.attempt(['fetch', '--quiet', '--no-tags', 'origin', `${ref}:${ref}`]);
		listed = await git.attempt(['ls-tree', '-r', commit, '--', folder]);
	}
	if (listed === undefined)
		throw new ExpectedCliError(`The reviewed plan commit ${commit} is not here. Fetch ${ref}.`);
	const head = new Map(entries(await git.run(['ls-tree', '-r', 'HEAD', '--', folder])));
	const reviewed = entries(listed);
	const moved = reviewed.filter(([path, blob]) => head.get(path) !== blob).map(([path]) => path);
	if (moved.length || !reviewed.length) return moved.length ? moved : [folder];
	const edited = await git.run([
		'diff',
		'--name-only',
		'HEAD',
		'--',
		...reviewed.map(([path]) => path)
	]);
	return edited.split('\n').filter(Boolean);
}

/** Pure: `git ls-tree -r` lines as path and blob pairs. */
const entries = (listing: string): [string, string][] =>
	listing
		.split('\n')
		.filter(Boolean)
		.map((line) => {
			const [meta, path] = line.split('\t');
			return [path, meta.split(' ')[2]];
		});
