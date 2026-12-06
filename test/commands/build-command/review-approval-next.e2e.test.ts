import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { designCanvasPublisher } from '../../../src/commands/development-tooling/build-command/designCanvasPublish';
import { mockDesignModel } from '../../../src/commands/development-tooling/build-command/designDrawMock';
import { drawPageDesign } from '../../../src/commands/development-tooling/build-command/designPageDraw';
import { postPlanReview } from '../../../src/commands/development-tooling/build-command/planReviewPost';
import {
	advanceApprovedReview,
	resolveApprovedReview
} from '../../../src/commands/development-tooling/build-command/reviewApprovalNext';
import { followApprovedReviews } from '../../../src/commands/development-tooling/build-command/reviewApprovalFollow';
import { paidCliSpies } from '../../support/paidCliSpies';
import { withTempDir, withTempRepo } from '../../support/temporary';
import { pushableRepo } from './designPageDrawFixture';
import { designReviewTracker } from './reviewReworkFixture';

const tinyPng = Buffer.from(
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
	'base64'
);

async function commitPublishedPlan(
	root: string,
	git: (...args: string[]) => string,
	page: string,
	designRevision: string,
	approvalItem: string
) {
	const folder = `output/build-plans/${page}/run-1`;
	await mkdir(join(root, folder), { recursive: true });
	await writeFile(join(root, folder, 'crop.png'), tinyPng);
	await writeFile(
		join(root, folder, 'run.json'),
		JSON.stringify(
			{
				result: {
					name: page,
					designRevision,
					approvalItem,
					main: [{ name: 'Page shell', description: 'Main', usedBy: [], image: 'crop.png' }],
					shared: [],
					data: []
				}
			},
			null,
			2
		) + '\n'
	);
	git('add', folder, `designs/pages/${page}.json`);
	git('commit', '-qm', `plan ${page}`);
	const commit = git('rev-parse', 'HEAD');
	git('update-ref', `refs/harness/build-plans/${commit}`, commit);
	await writeFile(
		join(root, folder, 'publication.json'),
		JSON.stringify({ commit, ref: `refs/harness/build-plans/${commit}` }, null, 2) + '\n'
	);
	return {
		folder,
		commit,
		plan: {
			name: page,
			folder,
			main: [{ name: 'Page shell', description: 'Main', usedBy: [], image: 'crop.png' }],
			shared: [],
			data: []
		}
	};
}

test(
	'runs design, plan and build from two Approve answers with no typed command and $0 spend',
	() =>
		withTempDir('review-chain-remote-', (remote) =>
			withTempRepo(async (repository) => {
				await pushableRepo(repository, join(remote, 'origin.git'));
				const spies = await paidCliSpies(repository.root);
				const tracker = designReviewTracker();
				const events: string[] = [];
				let buildGateAsked = false;

				const outcome = await followApprovedReviews(repository.root, 'Pilot', {
					call: tracker.call,
					runDesign: async () => {
						events.push('design');
						return drawPageDesign(
							repository.root,
							'Pilot',
							{},
							{
								call: tracker.call,
								publisher: designCanvasPublisher(repository.root),
								model: mockDesignModel('success')
							}
						);
					},
					runPlan: async (page, ctx) => {
						events.push(`plan:${ctx.commit}`);
						const published = await commitPublishedPlan(
							repository.root,
							repository.git,
							page,
							ctx.commit,
							ctx.item
						);
						const posted = await postPlanReview(repository.root, published.plan, {
							call: tracker.call,
							readColourRoles: async () => undefined
						});
						return {
							folder: published.folder,
							commit: published.commit,
							review: { item: posted.item, question: posted.question }
						};
					},
					runBuild: async (page, ctx) => {
						events.push(`build:${ctx.commit}`);
						return { mode: 'MOCK', status: 'complete', page, gateAsked: buildGateAsked };
					},
					waitForAnswer: async (ask) => {
						if (ask.kind === 'design' || ask.kind === 'plan') {
							await tracker.answer(ask.item, 'Approve', 'Daniel');
						} else {
							buildGateAsked = true;
						}
					}
				});

				expect(outcome.status).toBe('complete');
				expect(events.map((e) => e.split(':')[0])).toEqual(['design', 'plan', 'build']);
				expect(buildGateAsked).toBe(false);
				const manifest = JSON.parse(
					await readFile(join(repository.root, 'designs/pages/Pilot.json'), 'utf8')
				);
				expect(manifest).toMatchObject({
					page: 'Pilot',
					decision: 'approved',
					revision: outcome.design.commit
				});
				expect(outcome.build.result).toMatchObject({ status: 'complete', gateAsked: false });
				expect(await spies.paid()).toBe('');
			})
		),
	120_000
);

test(
	'refuses to start plan when design Approve is stale, unpinned, or not Approve',
	() =>
		withTempDir('review-design-stale-', (remote) =>
			withTempRepo(async (repository) => {
				await pushableRepo(repository, join(remote, 'origin.git'));
				const tracker = designReviewTracker();
				const drawn = await drawPageDesign(
					repository.root,
					'Pilot',
					{},
					{
						call: tracker.call,
						publisher: designCanvasPublisher(repository.root),
						model: mockDesignModel('success')
					}
				);
				const commit1 = /tree\/([0-9a-f]{40})\/designs\/pilot$/.exec(drawn.review!.design)![1];
				const planCalls: string[] = [];

				// 1. Non-Approve answer does not start plan.
				await tracker.answer(drawn.review!.item, 'Request changes\nMove the header.', 'Daniel');
				expect(
					await resolveApprovedReview(repository.root, drawn.review!.item, {
						call: tracker.call,
						expectedCommit: commit1
					})
				).toBeNull();

				// 2. Approve for a different (stale) expectedCommit does not start plan.
				await tracker.answer(drawn.review!.item, 'Approve', 'Daniel');
				const staleCommit = '0'.repeat(40);
				await expect(
					advanceApprovedReview(repository.root, drawn.review!.item, {
						call: tracker.call,
						expectedCommit: staleCommit,
						runPlan: async (page) => {
							planCalls.push(page);
							return {};
						}
					})
				).rejects.toThrow(/pinned|approved|commit/i);
				expect(planCalls).toEqual([]);
			})
		),
	90_000
);

test(
	'refuses to start build when plan changed after Approve or question hash is stale',
	() =>
		withTempDir('review-plan-stale-', (remote) =>
			withTempRepo(async (repository) => {
				await pushableRepo(repository, join(remote, 'origin.git'));
				const tracker = designReviewTracker();
				const drawn = await drawPageDesign(
					repository.root,
					'Pilot',
					{},
					{
						call: tracker.call,
						publisher: designCanvasPublisher(repository.root),
						model: mockDesignModel('success')
					}
				);
				const designCommit = /tree\/([0-9a-f]{40})\/designs\/pilot$/.exec(drawn.review!.design)![1];
				await tracker.answer(drawn.review!.item, 'Approve', 'Daniel');
				await advanceApprovedReview(repository.root, drawn.review!.item, {
					call: tracker.call,
					expectedCommit: designCommit,
					runPlan: async (page, ctx) => {
						const published = await commitPublishedPlan(
							repository.root,
							repository.git,
							page,
							ctx.commit,
							ctx.item
						);
						return postPlanReview(repository.root, published.plan, {
							call: tracker.call,
							readColourRoles: async () => undefined
						});
					}
				});

				const rev = JSON.parse(
					await readFile(
						join(repository.root, 'output/build-plans/Pilot/run-1/review.json'),
						'utf8'
					)
				);
				await tracker.answer(rev.item, 'Approve', 'Daniel');

				// Mutate a reviewed plan file after Approve — build must be refused.
				await writeFile(
					join(repository.root, 'output/build-plans/Pilot/run-1/run.json'),
					JSON.stringify({ tampered: true })
				);
				const buildCalls: string[] = [];
				await expect(
					advanceApprovedReview(repository.root, rev.item, {
						call: tracker.call,
						runBuild: async (page) => {
							buildCalls.push(page);
							return {};
						}
					})
				).rejects.toThrow(/changed since review/i);
				expect(buildCalls).toEqual([]);

				// Restore file, then test wrong question hash (stale approval).
				repository.git('checkout', '--', 'output/build-plans/Pilot/run-1/run.json');
				const staleHash = createHash('sha256').update('old-plan').digest('hex').slice(0, 12);
				await tracker.call(['flag', rev.item, `Review the plan (${staleHash})?`]);
				await tracker.answer(rev.item, 'Approve', 'Daniel');
				await expect(
					advanceApprovedReview(repository.root, rev.item, {
						call: tracker.call,
						runBuild: async (page) => {
							buildCalls.push(page);
							return {};
						}
					})
				).rejects.toThrow(/not approved/i);
				expect(buildCalls).toEqual([]);
			})
		),
	90_000
);
