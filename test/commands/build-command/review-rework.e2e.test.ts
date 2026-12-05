import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { delimiter, join } from 'node:path';
import { expect, test } from 'vitest';
import { designCanvasPublisher } from '../../../src/commands/development-tooling/build-command/designCanvasPublish';
import {
	mockDesignModel,
	mockDesignPublisher,
	mockDesignTracker
} from '../../../src/commands/development-tooling/build-command/designDrawMock';
import { drawPageDesign } from '../../../src/commands/development-tooling/build-command/designPageDraw';
import { runHarness } from '../../support/cli';
import { paidCliSpies } from '../../support/paidCliSpies';
import { withTempDir, withTempRepo } from '../../support/temporary';
import { artboard, seedArtboard, seedApproval } from '../../support/build-plan-fixture';
import { approvedPage, pushableRepo } from './designPageDrawFixture';
import type { TemporaryRepo } from '../../support/temporary.types';

/** Stateful offline tracker supporting design review post + Daniel answer in-process. */
function designReviewTracker() {
	const base = mockDesignTracker();
	const answers = new Map<
		string,
		{ resolved: boolean; needs_daniel: boolean; answer?: string; answered_by?: string; question?: string; design?: string }
	>();
	let lastItem = '';
	const call = async (args: string[], okCodes?: number[]) => {
		const [cmd, id] = args;
		if (cmd === 'flag') {
			const designIdx = args.indexOf('--design');
			const prev = answers.get(id) ?? { resolved: false, needs_daniel: true };
			answers.set(id, {
				...prev,
				resolved: false,
				needs_daniel: true,
				question: args[2],
				...(designIdx !== -1 ? { design: args[designIdx + 1] } : {})
			});
		}
		if (cmd === 'show') {
			const raw = JSON.parse(await base.call(args, okCodes)) as Record<string, unknown>;
			const state = answers.get(id);
			if (!state) return JSON.stringify(raw);
			return JSON.stringify({
				...raw,
				resolved: state.resolved,
				needs_daniel: state.needs_daniel,
				...(state.question ? { question: state.question } : {}),
				...(state.answer !== undefined ? { answer: state.answer } : {}),
				...(state.answered_by ? { answered_by: state.answered_by } : {}),
				...(state.design ? { attachments: [{ kind: 'design', url: state.design }] } : {})
			});
		}
		const out = await base.call(args, okCodes);
		if (cmd === 'add') lastItem = (JSON.parse(out) as { id: string }).id;
		return out;
	};
	const answer = (id: string, text: string, by = 'Daniel') => {
		const prev = answers.get(id) ?? { resolved: false, needs_daniel: true };
		answers.set(id, { ...prev, resolved: true, needs_daniel: false, answer: text, answered_by: by });
	};
	return { call, answer, lastItem: () => lastItem };
}

/** Stateful `tracker` + `claude` bin scripts in `root/fixture-bin` for CLI plan rework tests ($0). */
async function installPlanReviewBins(root: string, designRevision: string, artboardBlob: string) {
	const dir = join(root, 'fixture-bin');
	await mkdir(dir, { recursive: true });
	const stateFile = join(dir, 'tracker-state.json');
	const url = `https://github.com/dafuga/harness/tree/${designRevision}/designs/example`;
	const artifact = { links: [{ url }] };
	const hash = createHash('sha256').update(JSON.stringify(artifact)).digest('hex').slice(0, 12);
	const initial = {
		items: {
			fixture: {
				id: 'fixture',
				title: 'Approve ExamplePage',
				project: 'harness',
				resolved: true,
				needs_daniel: false,
				answered_by: 'Daniel',
				answer: 'Approve',
				question: `Review the design (${hash})?`,
				attachments: [{ kind: 'design', url }],
				planning: { artifacts: { design: artifact } }
			}
		}
	};
	await writeFile(stateFile, JSON.stringify(initial, null, 2));
	const trackerScript = `#!/usr/bin/env bun
import { readFileSync, writeFileSync } from 'node:fs';
const statePath = ${JSON.stringify(stateFile)};
const state = JSON.parse(readFileSync(statePath, 'utf8'));
const args = process.argv.slice(2);
const cmd = args[0];
if (cmd === 'check') {
	const title = args[1];
	const open = Object.values(state.items).filter((i) => i.title === title).map((i) => ({ id: i.id, title: i.title }));
	console.log(JSON.stringify({ open, ignored: [] }));
} else if (cmd === 'add') {
	const title = args[1];
	const id = 'planrev1';
	state.items[id] = { id, title, project: 'harness', resolved: false, needs_daniel: false };
	writeFileSync(statePath, JSON.stringify(state, null, 2));
	console.log(JSON.stringify(state.items[id]));
} else if (cmd === 'unlaunch' || cmd === 'note') {
	console.log('{}');
} else if (cmd === 'flag') {
	const id = args[1];
	const question = args[2];
	const cur = state.items[id] ?? { id, project: 'harness' };
	state.items[id] = { ...cur, question, needs_daniel: true, resolved: false, answer: null, answered_by: null };
	writeFileSync(statePath, JSON.stringify(state, null, 2));
	console.log('{}');
} else if (cmd === 'show') {
	const id = args[1];
	console.log(JSON.stringify(state.items[id] ?? {}));
} else {
	console.log('{}');
}
`;
	await writeFile(join(dir, 'tracker'), trackerScript, { mode: 0o755 });
	const env = await seedApproval(root, designRevision, artboardBlob);
	// Restore our stateful tracker over seedApproval's static one while keeping pretendClaude.
	await writeFile(join(dir, 'tracker'), trackerScript, { mode: 0o755 });
	return { env, stateFile };
}

async function seedApprovedPlanPage(repository: TemporaryRepo) {
	const { root, git } = repository;
	await seedArtboard(root);
	git('add', '.');
	git('commit', '-qm', 'design canvas');
	const revision = git('rev-parse', 'HEAD');
	const blob = git('rev-parse', 'HEAD:' + artboard);
	const { env, stateFile } = await installPlanReviewBins(root, revision, blob);
	git('add', 'specification');
	git('commit', '-qm', 'approved design request');
	const saved = await runHarness(['design', 'page', 'ExamplePage'], root, true, env);
	expect(saved.stdout).toContain('designs/pages/ExamplePage.json');
	await rm(join(root, 'specification'), { recursive: true });
	git('add', '-A', 'designs', 'specification');
	git('commit', '-qm', 'saved design manifest');
	return { env, stateFile };
}

test(
	'a non-Approve answer to a design review reworks the same canvas as a new commit with Daniel words unchanged',
	() =>
		withTempDir('design-rework-remote-', (remote) =>
			withTempRepo(async (repository) => {
				const bare = await pushableRepo(repository, join(remote, 'origin.git'));
				const spies = await paidCliSpies(repository.root);
				const tracker = designReviewTracker();
				const baseModel = mockDesignModel('success');
				const promptsRun1: string[] = [];
				const promptsRun2: string[] = [];
				const makeModel = (sink: string[]) => async (cwd: string, req: { prompt: string; stage: string; images: Buffer[] }) => {
					sink.push(req.prompt);
					return baseModel(cwd, req);
				};

				const first = await drawPageDesign(
					repository.root,
					'Pilot',
					{},
					{
						call: tracker.call,
						publisher: designCanvasPublisher(repository.root),
						model: makeModel(promptsRun1)
					}
				);
				expect(first.status).toBe('review');
				expect(first.canvas).toBe('pilot');
				const commit1 = /tree\/([0-9a-f]{40})\/designs\/pilot$/.exec(first.review!.design)![1];
				const question1 = first.review!.question;

				const danielWords = 'Keep the filter bar on one line and enlarge the Add button.';
				tracker.answer(first.review!.item, 'Request changes\n' + danielWords);

				const second = await drawPageDesign(
					repository.root,
					'Pilot',
					{},
					{
						call: tracker.call,
						publisher: designCanvasPublisher(repository.root),
						model: makeModel(promptsRun2)
					}
				);
				expect(second.status).toBe('review');
				expect(second.canvas).toBe('pilot');
				expect(second.review!.item).toBe(first.review!.item);
				const commit2 = /tree\/([0-9a-f]{40})\/designs\/pilot$/.exec(second.review!.design)![1];
				expect(commit2).not.toBe(commit1);
				expect(bare('rev-parse', `${commit2}^1`)).toBe(commit1);
				expect(second.review!.question).not.toBe(question1);
				expect(second.review!.question).toMatch(/^Review the design \([0-9a-f]{12}\)\?$/);
				expect(promptsRun2.some((p) => p.includes(danielWords))).toBe(true);
				expect(await spies.paid()).toBe('');
			})
		),
	120_000
);

test(
	'a non-Approve answer on a redraw design review keeps the same -redraw canvas and does not short-circuit on old approval',
	() =>
		withTempRepo(async (repository) => {
			await approvedPage(repository);
			await mkdir(join(repository.root, 'designs/pilot'), { recursive: true });
			await writeFile(join(repository.root, 'designs/pilot/canvas.json'), '{"schemaVersion":1,"title":"Pilot","artboards":[]}');
			const tracker = designReviewTracker();
			const baseModel = mockDesignModel('success');
			const prompts: string[] = [];

			const first = await drawPageDesign(
				repository.root,
				'Pilot',
				{ redraw: true },
				{
					call: tracker.call,
					publisher: mockDesignPublisher,
					compareReferences: false,
					model: async (cwd, req) => baseModel(cwd, req)
				}
			);
			expect(first.canvas).toBe('pilot-redraw');
			const commit1 = /tree\/([0-9a-f]{40})\/designs\/pilot-redraw$/.exec(first.review!.design)![1];

			const words = 'Restore 100% height on the left sidebar — do not clip.';
			tracker.answer(first.review!.item, words);

			const second = await drawPageDesign(
				repository.root,
				'Pilot',
				{},
				{
					call: tracker.call,
					publisher: mockDesignPublisher,
					compareReferences: false,
					model: async (cwd, req) => {
						prompts.push(req.prompt);
						return baseModel(cwd, req);
					}
				}
			);
			expect(second.canvas).toBe('pilot-redraw');
			const commit2 = /tree\/([0-9a-f]{40})\/designs\/pilot-redraw$/.exec(second.review!.design)![1];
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

			const first = JSON.parse(
				(await runHarness(['plan', 'page', 'ExamplePage', '--json'], repository.root, true, runEnv))
					.stdout
			);
			const pub1 = JSON.parse(
				await readFile(join(repository.root, first.imageFolder, 'publication.json'), 'utf8')
			);
			const rev1 = JSON.parse(
				await readFile(join(repository.root, first.imageFolder, 'review.json'), 'utf8')
			);
			expect(rev1.question).toMatch(/^Review the plan \([0-9a-f]{12}\)\?$/);
			expect(repository.git('rev-parse', pub1.ref)).toBe(pub1.commit);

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

			const second = JSON.parse(
				(await runHarness(['plan', 'page', 'ExamplePage', '--json'], repository.root, true, runEnv))
					.stdout
			);
			expect(second.imageFolder).not.toBe(first.imageFolder);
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
	'harness plan page --mock --replies accepts --feedback and passes Daniel words unchanged at $0',
	() =>
		withTempRepo(async (repository) => {
			const { env } = await seedApprovedPlanPage(repository);
			const spies = await paidCliSpies(repository.root);
			const runEnv = { ...env, PATH: env.PATH + delimiter + join(repository.root, 'paid-bin') };
			const recorded = JSON.parse(
				(await runHarness(['plan', 'page', 'ExamplePage', '--json'], repository.root, true, runEnv))
					.stdout
			);
			const danielWords = 'Group Message actions with the Send button row.';
			const replayed = JSON.parse(
				(
					await runHarness(
						[
							'plan',
							'page',
							'ExamplePage',
							'--mock',
							'--replies',
							recorded.imageFolder,
							'--feedback',
							danielWords,
							'--json'
						],
						repository.root,
						true,
						runEnv
					)
				).stdout
			);
			expect(replayed.mock).toMatch(/^MOCK/);
			for (const stage of ['data', 'main', 'shared']) {
				const step = JSON.parse(
					await readFile(join(repository.root, replayed.imageFolder, `step-${stage}-1.json`), 'utf8')
				);
				expect(step.inputs.prompt).toContain(danielWords);
			}
			expect(await spies.paid()).toBe('');
		}),
	90_000
);
