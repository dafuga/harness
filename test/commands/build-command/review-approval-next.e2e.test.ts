import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { followApprovedReviews } from '../../../src/commands/development-tooling/build-command/reviewApprovalFollow';
import {
	advanceApprovedReview,
	isDeliveryReviewItem,
	resolveApprovedReview
} from '../../../src/commands/development-tooling/build-command/reviewApprovalNext';
import { paidCliSpies } from '../../support/paidCliSpies';
import { withTempDir, withTempRepo } from '../../support/temporary';
import { pushableRepo } from './designPageDrawFixture';
import { drawMockDesign, publishAndPostPlan } from './reviewApprovalFixture';
import { designReviewTracker } from './reviewReworkFixture';

const withRemoteRepo = (
	prefix: string,
	run: (repo: Parameters<Parameters<typeof withTempRepo>[0]>[0]) => Promise<void>
) =>
	withTempDir(prefix, (remote) =>
		withTempRepo(async (repo) => {
			await pushableRepo(repo, join(remote, 'origin.git'));
			await run(repo);
		})
	);

test(
	'runs design, plan and build from two Approve answers with no typed command and $0 spend',
	() =>
		withRemoteRepo('review-chain-remote-', async (repo) => {
			const spies = await paidCliSpies(repo.root);
			const tracker = designReviewTracker();
			const events: string[] = [];
			let buildGateAsked = false;

			const outcome = await followApprovedReviews(repo.root, 'Pilot', {
				call: tracker.call,
				runDesign: async () => {
					events.push('design');
					return drawMockDesign(repo.root, 'Pilot', tracker.call);
				},
				runPlan: async (page, ctx) => {
					events.push('plan');
					return publishAndPostPlan(repo, {
						page,
						designRevision: ctx.commit,
						approvalItem: ctx.item,
						call: tracker.call
					});
				},
				runBuild: async (page) => {
					events.push('build');
					return { mode: 'MOCK', status: 'complete', page, gateAsked: buildGateAsked };
				},
				waitForAnswer: async (ask) => {
					if (ask.kind === 'design' || ask.kind === 'plan')
						await tracker.answer(ask.item, 'Approve', 'Daniel');
					else buildGateAsked = true;
				}
			});

			expect(outcome.status).toBe('complete');
			expect(events).toEqual(['design', 'plan', 'build']);
			expect(buildGateAsked).toBe(false);
			const manifest = JSON.parse(
				await readFile(join(repo.root, 'designs/pages/Pilot.json'), 'utf8')
			);
			expect(manifest).toMatchObject({
				page: 'Pilot',
				decision: 'approved',
				revision: outcome.design.commit
			});
			expect(outcome.build?.result).toMatchObject({ status: 'complete', gateAsked: false });
			expect(await spies.paid()).toBe('');
		}),
	120_000
);

test(
	'refuses to start plan when design Approve is stale, unpinned, or not Approve',
	() =>
		withRemoteRepo('review-design-stale-', async (repo) => {
			const tracker = designReviewTracker();
			const drawn = await drawMockDesign(repo.root, 'Pilot', tracker.call);
			const commit1 = /tree\/([0-9a-f]{40})\/designs\/pilot$/.exec(drawn.review!.design)![1];
			const planCalls: string[] = [];

			await tracker.answer(drawn.review!.item, 'Request changes\nMove the header.', 'Daniel');
			expect(
				await resolveApprovedReview(repo.root, drawn.review!.item, {
					call: tracker.call,
					expectedCommit: commit1
				})
			).toBeNull();

			await tracker.answer(drawn.review!.item, 'Approve', 'Daniel');
			await expect(
				advanceApprovedReview(repo.root, drawn.review!.item, {
					call: tracker.call,
					expectedCommit: '0'.repeat(40),
					runPlan: async (page) => planCalls.push(page)
				})
			).rejects.toThrow(/pinned|approved|commit/i);
			expect(planCalls).toEqual([]);
		}),
	90_000
);

test(
	'refuses to start build when plan changed after Approve or question hash is stale',
	() =>
		withRemoteRepo('review-plan-stale-', async (repo) => {
			const tracker = designReviewTracker();
			const drawn = await drawMockDesign(repo.root, 'Pilot', tracker.call);
			const designCommit = /tree\/([0-9a-f]{40})\/designs\/pilot$/.exec(drawn.review!.design)![1];
			await tracker.answer(drawn.review!.item, 'Approve', 'Daniel');
			await advanceApprovedReview(repo.root, drawn.review!.item, {
				call: tracker.call,
				expectedCommit: designCommit,
				runPlan: (page, ctx) =>
					publishAndPostPlan(repo, {
						page,
						designRevision: ctx.commit,
						approvalItem: ctx.item,
						call: tracker.call
					})
			});

			const revPath = join(repo.root, 'output/build-plans/Pilot/run-1/review.json');
			const rev = JSON.parse(await readFile(revPath, 'utf8'));
			await tracker.answer(rev.item, 'Approve', 'Daniel');

			const runPath = join(repo.root, 'output/build-plans/Pilot/run-1/run.json');
			const parsed = JSON.parse(await readFile(runPath, 'utf8'));
			parsed.result.main[0].description = 'Tampered after approval';
			await writeFile(runPath, JSON.stringify(parsed, null, 2) + '\n');
			const buildCalls: string[] = [];
			const runBuild = async (page: string) => buildCalls.push(page);
			await expect(
				advanceApprovedReview(repo.root, rev.item, { call: tracker.call, runBuild })
			).rejects.toThrow(/changed since review/i);

			repo.git('checkout', '--', 'output/build-plans/Pilot/run-1/run.json');
			const staleHash = createHash('sha256').update('old-plan').digest('hex').slice(0, 12);
			await tracker.call(['flag', rev.item, `Review the plan (${staleHash})?`]);
			await tracker.answer(rev.item, 'Approve', 'Daniel');
			await expect(
				advanceApprovedReview(repo.root, rev.item, { call: tracker.call, runBuild })
			).rejects.toThrow(/not approved/i);
			expect(buildCalls).toEqual([]);
		}),
	90_000
);

test(
	'followApprovedReviews stops on non-Approve without starting the next command',
	() =>
		withRemoteRepo('review-stop-non-approve-', async (repo) => {
			const tracker = designReviewTracker();
			const started: string[] = [];
			const stop = await followApprovedReviews(repo.root, 'Pilot', {
				call: tracker.call,
				runDesign: () => drawMockDesign(repo.root, 'Pilot', tracker.call),
				runPlan: async () => started.push('plan'),
				runBuild: async () => started.push('build'),
				waitForAnswer: async (ask) => {
					expect(await isDeliveryReviewItem(ask.item, tracker.call)).toBe(true);
					expect(await isDeliveryReviewItem('not-a-review', tracker.call)).toBe(false);
					await tracker.answer(ask.item, 'Request changes\nTry again.', 'Daniel');
				}
			});
			expect(stop.status).toBe('not-approved');
			expect(stop.stage).toBe('design');
			expect(started).toEqual([]);
		}),
	90_000
);
