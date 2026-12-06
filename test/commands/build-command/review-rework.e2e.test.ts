import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { delimiter, join } from 'node:path';
import { expect, test } from 'vitest';
import { designCanvasPublisher } from '../../../src/commands/development-tooling/build-command/designCanvasPublish';
import {
	mockDesignModel,
	mockDesignPublisher
} from '../../../src/commands/development-tooling/build-command/designDrawMock';
import { drawPageDesign } from '../../../src/commands/development-tooling/build-command/designPageDraw';
import { runHarness } from '../../support/cli';
import { paidCliSpies } from '../../support/paidCliSpies';
import { withTempDir, withTempRepo } from '../../support/temporary';
import { approvedPage, pushableRepo } from './designPageDrawFixture';
import { designReviewTracker, seedApprovedPlanPage } from './reviewReworkFixture';

test(
	'a non-Approve answer to a design review reworks the same canvas as a new commit with Daniel words unchanged',
	() =>
		withTempDir('design-rework-remote-', (remote) =>
			withTempRepo(async (repository) => {
				const bare = await pushableRepo(repository, join(remote, 'origin.git'));
				const spies = await paidCliSpies(repository.root);
				const tracker = designReviewTracker();
				const baseModel = mockDesignModel('success');
				const promptsRun2: string[] = [];
				const draw = (sink: string[]) =>
					drawPageDesign(
						repository.root,
						'Pilot',
						{},
						{
							call: tracker.call,
							publisher: designCanvasPublisher(repository.root),
							model: async (cwd, req) => {
								sink.push(req.prompt);
								return baseModel(cwd, req);
							}
						}
					);
				const first = await draw([]);
				const commit1 = /tree\/([0-9a-f]{40})\/designs\/pilot$/.exec(first.review!.design)![1];
				const words = 'Keep the filter bar on one line and enlarge the Add button.';
				await tracker.answer(first.review!.item, 'Request changes\n' + words);
				const second = await draw(promptsRun2);
				expect(second.status).toBe('review');
				expect(second.canvas).toBe('pilot');
				expect(second.review!.item).toBe(first.review!.item);
				const commit2 = /tree\/([0-9a-f]{40})\/designs\/pilot$/.exec(second.review!.design)![1];
				expect(commit2).not.toBe(commit1);
				expect(bare('rev-parse', `${commit2}^1`)).toBe(commit1);
				expect(second.review!.question).not.toBe(first.review!.question);
				expect(promptsRun2.some((p) => p.includes(words))).toBe(true);
				expect(await spies.paid()).toBe('');
			})
		),
	120_000
);

test(
	'a non-Approve answer on a redraw design review keeps the same -redraw canvas',
	() =>
		withTempRepo(async (repository) => {
			await approvedPage(repository);
			await mkdir(join(repository.root, 'designs/pilot'), { recursive: true });
			await writeFile(
				join(repository.root, 'designs/pilot/canvas.json'),
				'{"schemaVersion":1,"title":"Pilot","artboards":[]}'
			);
			const tracker = designReviewTracker();
			const baseModel = mockDesignModel('success');
			const prompts: string[] = [];
			const draw = (redraw: boolean, sink: string[]) =>
				drawPageDesign(
					repository.root,
					'Pilot',
					{ redraw },
					{
						call: tracker.call,
						publisher: mockDesignPublisher,
						compareReferences: false,
						model: async (cwd, req) => {
							sink.push(req.prompt);
							return baseModel(cwd, req);
						}
					}
				);
			const first = await draw(true, []);
			expect(first.canvas).toBe('pilot-redraw');
			const commit1 = /tree\/([0-9a-f]{40})\/designs\/pilot-redraw$/.exec(first.review!.design)![1];
			const words = 'Restore 100% height on the left sidebar — do not clip.';
			await tracker.answer(first.review!.item, words);
			const second = await draw(false, prompts);
			expect(second.canvas).toBe('pilot-redraw');
			const commit2 = /tree\/([0-9a-f]{40})\/designs\/pilot-redraw$/.exec(
				second.review!.design
			)![1];
			expect(commit2).not.toBe(commit1);
			expect(second.review!.question).not.toBe(first.review!.question);
			expect(prompts.some((p) => p.includes(words))).toBe(true);
		}),
	90_000
);

test(
	'a non-Approve answer to a plan review reworks the plan as a new commit and asks a new review question with Daniel words unchanged',
	() =>
		withTempRepo(async (repository) => {
			const { env, stateFile } = await seedApprovedPlanPage(repository);
			const spies = await paidCliSpies(repository.root);
			const runEnv = { ...env, PATH: env.PATH + delimiter + join(repository.root, 'paid-bin') };
			const runPlan = (extra: string[] = []) =>
				runHarness(
					['plan', 'page', 'ExamplePage', ...extra, '--json'],
					repository.root,
					true,
					runEnv
				).then((r) => JSON.parse(r.stdout));
			const first = await runPlan();
			const pub1 = JSON.parse(
				await readFile(join(repository.root, first.imageFolder, 'publication.json'), 'utf8')
			);
			const rev1 = JSON.parse(
				await readFile(join(repository.root, first.imageFolder, 'review.json'), 'utf8')
			);
			const danielWords = 'Keep Unread count inside Page title and reuse Action button for Send.';
			const state = JSON.parse(await readFile(stateFile, 'utf8'));
			state.items[rev1.item] = {
				...state.items[rev1.item],
				resolved: true,
				needs_daniel: false,
				answered_by: 'Daniel via Hub',
				answer: `Request changes\n${danielWords}`
			};
			await writeFile(stateFile, JSON.stringify(state, null, 2));
			const second = await runPlan();
			const pub2 = JSON.parse(
				await readFile(join(repository.root, second.imageFolder, 'publication.json'), 'utf8')
			);
			const rev2 = JSON.parse(
				await readFile(join(repository.root, second.imageFolder, 'review.json'), 'utf8')
			);
			expect(pub2.commit).not.toBe(pub1.commit);
			expect(repository.git('rev-parse', pub2.ref)).toBe(pub2.commit);
			expect(rev2.item).toBe(rev1.item);
			expect(rev2.question).not.toBe(rev1.question);
			expect(rev2.question).toMatch(/^Review the plan \([0-9a-f]{12}\)\?$/);
			for (const stage of ['data', 'main', 'shared']) {
				const step = JSON.parse(
					await readFile(join(repository.root, second.imageFolder, `step-${stage}-1.json`), 'utf8')
				);
				expect(step.inputs.prompt).toContain(danielWords);
			}
			expect(await spies.paid()).toBe('');
		}),
	90_000
);

test(
	'harness design/plan --mock accept --feedback and keep Daniel words unchanged at $0',
	() =>
		withTempRepo(async (repository) => {
			const { env } = await seedApprovedPlanPage(repository);
			const spies = await paidCliSpies(repository.root);
			const runEnv = { ...env, PATH: env.PATH + delimiter + join(repository.root, 'paid-bin') };
			const run = (args: string[]) =>
				runHarness(args, repository.root, true, runEnv).then((r) => JSON.parse(r.stdout));
			const design1 = await run(['design', 'page', 'Pilot', '--mock', '--json']);
			const design2 = await run([
				'design',
				'page',
				'Pilot',
				'--feedback',
				'Compact header',
				'--mock',
				'--json'
			]);
			expect(design2.canvas).toBe(design1.canvas);
			expect(design2.review.design).not.toBe(design1.review.design);
			expect(design2.review.question).not.toBe(design1.review.question);

			const recorded = await run(['plan', 'page', 'ExamplePage', '--json']);
			const planWords = 'Group Message actions with the Send button row.';
			const replayed = await run([
				'plan',
				'page',
				'ExamplePage',
				'--mock',
				'--replies',
				recorded.imageFolder,
				'--feedback',
				planWords,
				'--json'
			]);
			for (const stage of ['data', 'main', 'shared']) {
				const step = JSON.parse(
					await readFile(
						join(repository.root, replayed.imageFolder, `step-${stage}-1.json`),
						'utf8'
					)
				);
				expect(step.inputs.prompt).toContain(planWords);
			}
			expect(await spies.paid()).toBe('');
		}),
	90_000
);
