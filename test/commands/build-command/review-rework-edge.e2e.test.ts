import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { delimiter, join } from 'node:path';
import { expect, test } from 'vitest';
import { designCanvasPublisher } from '../../../src/commands/development-tooling/build-command/designCanvasPublish';
import { mockDesignModel } from '../../../src/commands/development-tooling/build-command/designDrawMock';
import { drawPageDesign } from '../../../src/commands/development-tooling/build-command/designPageDraw';
import { runHarness } from '../../support/cli';
import { withTempDir, withTempRepo } from '../../support/temporary';
import type { TemporaryRepo } from '../../support/temporary.types';
import { approvedPage, pushableRepo } from './designPageDrawFixture';
import { designReviewTracker, seedApprovedPlanPage } from './reviewReworkFixture';

const shallowClone = (origin: string, dest: string) =>
	execFileSync('git', ['clone', '-q', '--no-local', '--single-branch', '-b', 'main', origin, dest]);

async function seedPilotRejection(repository: TemporaryRepo, scratch: string) {
	const originBare = join(scratch, 'origin.git');
	const bare = await pushableRepo(repository, originBare);
	const tracker = designReviewTracker();
	const baseModel = mockDesignModel('success');
	const first = await drawPageDesign(
		repository.root,
		'Pilot',
		{},
		{ call: tracker.call, publisher: designCanvasPublisher(repository.root), model: baseModel }
	);
	const commit1 = /tree\/([0-9a-f]{40})\/designs\/pilot$/.exec(first.review!.design)![1];
	const words = 'Move filter chip to header';
	await tracker.answer(first.review!.item, `Request changes\n${words}`);
	return { originBare, bare, tracker, baseModel, commit1, words };
}

test(
	'design rework in a fresh clone fetches the reviewed commit for artboards and parent history',
	() =>
		withTempDir('design-rework-clone-', (scratch) =>
			withTempRepo(async (repository) => {
				const { originBare, bare, tracker, baseModel, commit1, words } = await seedPilotRejection(
					repository,
					scratch
				);
				const cloneA = join(scratch, 'clone-a');
				shallowClone(originBare, cloneA);
				const prompts: string[] = [];
				const clonePublisher = designCanvasPublisher(cloneA);
				const second = await drawPageDesign(
					cloneA,
					'Pilot',
					{},
					{
						call: tracker.call,
						publisher: { preflight: async () => {}, publish: clonePublisher.publish },
						model: async (cwd, req) => {
							prompts.push(req.prompt);
							return baseModel(cwd, req);
						}
					}
				);
				expect(prompts.some((p) => p.includes('Existing desktop artboard to rework:'))).toBe(true);
				expect(prompts.some((p) => p.includes(words))).toBe(true);

				const cloneB = join(scratch, 'clone-b');
				shallowClone(originBare, cloneB);
				const third = await designCanvasPublisher(cloneB).publish(
					join(cloneA, second.run),
					'pilot',
					{
						parent: commit1
					}
				);
				expect(bare('rev-parse', `${third.commit}^1`)).toBe(commit1);
			})
		),
	120_000
);

test(
	'plan rework falls back to open Review plan item when latest review.json item is already approved',
	() =>
		withTempRepo(async (repository) => {
			const { env, stateFile } = await seedApprovedPlanPage(repository);
			const runPlan = () =>
				runHarness(['plan', 'page', 'ExamplePage', '--json'], repository.root, true, env).then(
					(r) => JSON.parse(r.stdout)
				);
			const first = await runPlan();
			const rev1 = JSON.parse(
				await readFile(join(repository.root, first.imageFolder, 'review.json'), 'utf8')
			);
			const words = 'Move filters above the list.';
			const state = JSON.parse(await readFile(stateFile, 'utf8'));
			state.items[rev1.item] = {
				...state.items[rev1.item],
				resolved: true,
				needs_daniel: false,
				answered_by: 'Daniel',
				answer: 'Approve'
			};
			state.items.planrev2 = {
				id: 'planrev2',
				title: 'Review plan: ExamplePage',
				project: 'harness',
				resolved: true,
				needs_daniel: false,
				answered_by: 'Daniel',
				answer: `Request changes\n${words}`,
				question: 'Review the plan (1234567890ab)?'
			};
			await writeFile(stateFile, JSON.stringify(state, null, 2));
			const second = await runPlan();
			const rev2 = JSON.parse(
				await readFile(join(repository.root, second.imageFolder, 'review.json'), 'utf8')
			);
			expect(rev2.item).toBe('planrev2');
			const step = JSON.parse(
				await readFile(join(repository.root, second.imageFolder, 'step-data-1.json'), 'utf8')
			);
			expect(step.inputs.prompt).toContain(words);
		}),
	90_000
);

test(
	'approved page design still enters rework when Review design has non-Approve feedback on the same commit',
	() =>
		withTempRepo(async (repository) => {
			await approvedPage(repository);
			repository.git('remote', 'add', 'origin', 'https://github.com/example/other.git');
			const revision = repository.git('rev-parse', 'HEAD~1');
			const bin = join(repository.root, 'bin');
			await mkdir(bin, { recursive: true });
			const url = `https://github.com/dafuga/harness/tree/${revision}/designs/pilot-approved`;
			const item = {
				id: 'rev_same',
				title: 'Review design: Pilot',
				project: 'harness',
				resolved: true,
				needs_daniel: false,
				answered_by: 'Daniel',
				answer: 'Request changes\nWiden cards',
				question: 'Review the design (0123456789ab)?',
				attachments: [{ kind: 'design', url }],
				planning: { artifacts: { design: { links: [{ url }] } } }
			};
			await writeFile(
				join(bin, 'tracker'),
				`#!/usr/bin/env bun
const cmd = process.argv[2];
if (cmd === 'check') console.log(JSON.stringify({ open: [{ id: 'rev_same', title: 'Review design: Pilot' }], ignored: [] }));
else if (cmd === 'show') console.log(JSON.stringify(${JSON.stringify(item)}));
else console.log('{}');
`,
				{ mode: 0o755 }
			);
			const env = { PATH: bin + delimiter + process.env.PATH, HARNESS_ANALYTICS_DISABLED: '1' };
			const result = await runHarness(
				['design', 'page', 'Pilot', '--json'],
				repository.root,
				false,
				env
			);
			expect(result.exitCode).toBe(1);
			expect(result.stderr).toContain('A design review pins a dafuga/harness commit');
		}),
	60_000
);
