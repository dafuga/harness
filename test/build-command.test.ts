import { readFile, rm, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { runHarness } from './support/cli';
import { withTempRepo } from './support/temporary';
import {
	artboard,
	seedArtboard,
	seedApproval,
	seedNoteApproval,
	sharedParts
} from './support/build-plan-fixture';
import {
	checkAutomaticRetry,
	checkCropBoundaries,
	checkRejectedCrop,
	checkSeparatePieces
} from './support/build-plan-crop-checks';
import {
	checkModelReceipts,
	checkNoSynchronousCommands,
	checkRetry,
	checkStale,
	watchSynchronousCommands
} from './support/build-plan-run-checks';
import { seedChangedPage } from './support/build-plan-change-fixture';
import {
	checkChangeDecisions,
	checkVariantInsteadOfRename
} from './support/build-plan-change-checks';

test(
	'page planning requires its exact approved design even when a similarly named canvas exists',
	() =>
		withTempRepo(async ({ root, git }) => {
			await seedArtboard(root);
			git('add', '.');
			git('commit', '-qm', 'artboard without approval');
			const refs = git('show-ref');
			const failed = await runHarness(['build', 'page', 'ExamplePage', '--plan'], root, false);
			expect(failed.stderr).toContain('Run harness design page ExamplePage first');
			expect(failed.stderr).not.toContain('Plan model:');
			const component = await runHarness(['plan', 'component', 'NewCard'], root, false);
			expect(component.stderr).toContain('Run harness design component NewCard first');
			expect(git('show-ref')).toBe(refs);
		}),
	30000
);

test(
	'design gathers the same screen of every platform when the platform word sits inside the file name',
	() =>
		withTempRepo(async ({ root, git }) => {
			await seedArtboard(root);
			git('add', '.');
			git('commit', '-qm', 'design canvas');
			const env = await seedApproval(
				root,
				git('rev-parse', 'HEAD'),
				git('rev-parse', 'HEAD:' + artboard)
			);
			const screens = await seedNoteApproval(root, git);
			await runHarness(['design', 'page', 'ExampleNotePage'], root, true, env);
			const saved = await readFile(join(root, 'designs/pages/ExampleNotePage.json'), 'utf8');
			expect(JSON.parse(saved).artboards.map((a: { path: string }) => a.path)).toEqual(screens);
		}),
	30000
);

async function approvedExample(root: string, git: (...args: string[]) => string) {
	await seedArtboard(root);
	git('add', '.');
	git('commit', '-qm', 'design canvas');
	const revision = git('rev-parse', 'HEAD'),
		blob = git('rev-parse', 'HEAD:' + artboard);
	const env = await seedApproval(root, revision, blob);
	await watchSynchronousCommands(root);
	git('add', 'specification');
	git('commit', '-qm', 'approved design request');
	const save = await runHarness(['design', 'page', 'ExamplePage'], root, true, env);
	expect(save.stdout).toContain('designs/pages/ExamplePage.json');
	expect(save.stderr).not.toContain('Plan model:');
	await rm(join(root, 'specification'), { recursive: true });
	await mkdir(join(root, 'specification/features/planned'), { recursive: true });
	await writeFile(join(root, 'specification/features/planned/example.plan.json'), 'SOURCE_CANARY');
	git('add', 'designs', 'specification');
	git('commit', '-qm', 'only saved manifest and pictures');
	return { env, blob };
}

test(
	'design saves the approved pictures and page-name-only planning selects rendered elements with text and checks only final crop pixels',
	() =>
		withTempRepo(async ({ root, git }) => {
			const { env, blob } = await approvedExample(root, git);
			const result = JSON.parse(
				(await runHarness(['plan', 'page', 'ExamplePage', '--json'], root, true, env)).stdout
			);
			expect(result.generation.artboardBlob).toBe(blob);
			// No source is read, and with no earlier design and no unit nothing is planned as a change.
			expect([result.sourceRevision, result.change]).toEqual([undefined, undefined]);
			checkSharedBookkeeping(result.shared);
			expect(result.data[0]).toMatchObject({
				name: 'Message delivery',
				status: 'Implied by design'
			});
			expect(
				result.generation.steps
					.map((s: { stage: string }) => s.stage)
					.filter((s: string) => ['data', 'main', 'shared'].includes(s))
			).toEqual(['data', 'main', 'shared']);
			const file = (name: string) => join(root, result.imageFolder, name);
			const publication = JSON.parse(await readFile(file('publication.json'), 'utf8'));
			expect(git('rev-parse', publication.ref)).toBe(publication.commit);
			expect(git('show', publication.commit + ':' + result.imageFolder + '/plan.md')).toBe(
				(await readFile(file('plan.md'), 'utf8')).trim()
			);
			await checkVisualReview(file);
			await checkCropBoundaries(file);
			await checkSeparatePieces(file);
			await checkModelReceipts(file);
			await checkRetry(root, env);
			await checkAutomaticRetry(root, env);
			expect(JSON.parse(await readFile(file('check.json'), 'utf8'))).toMatchObject({
				passed: true,
				pictures: 22,
				chargedAttempts: expect.any(Number)
			});
			expect((await readFile(file(result.shared[0].image))).subarray(1, 4).toString()).toBe('PNG');
			const crowded = {
				flag: 'reject-extra',
				part: 'Page title',
				reason: 'Also shows the Send button'
			};
			await checkRejectedCrop(root, env, crowded);
			await checkRejectedCrop(root, env, { ...crowded, flag: 'grow-retry' });
			const wrong = {
				flag: 'reject-visual',
				part: 'Send button',
				reason: 'Wrong pictured control'
			};
			await checkRejectedCrop(root, env, wrong);
			// An incomplete answer from the last model keeps the rejected crop and still writes the table.
			const unsolved = { part: 'Page title', reason: 'Also shows the Mail breadcrumb' };
			await checkRejectedCrop(root, env, { ...unsolved, flag: 'omit-selection' });
			const silent = 'The picture check returned no verdict for this crop.';
			await checkRejectedCrop(root, env, { ...unsolved, flag: 'omit-verdict', reason: silent });
			await checkStale(root, env);
		}),
	300000
);

test(
	'planning a changed design of an existing page decides keep, adapt, new or replace for every part and changes a shared unit only additively',
	() =>
		withTempRepo(async ({ root, git }) => {
			const { env, previous } = await seedChangedPage(root, git);
			await watchSynchronousCommands(root);
			await checkChangeDecisions(root, env, previous);
			await checkVariantInsteadOfRename(root, env);
			await checkNoSynchronousCommands(root);
		}),
	180000
);
// Names, users and library fields the first model got slightly wrong are settled by code.
function checkSharedBookkeeping(
	shared: { name: string; decision: string; designMatch: unknown; usedBy: string[] }[]
) {
	expect(shared.map((s) => [s.name, s.decision, s.designMatch])).toEqual([
		['Send button', 'reuse', 'Action button'],
		...sharedParts.slice(1).map((name) => [name, 'new', null])
	]);
	// A user that names no listed part falls back to the page itself.
	const page = 'ExamplePage';
	const users = ['Message actions', 'Message actions', page, 'Message actions'];
	users.push(...Array<string>(5).fill(page), 'First panel', ...Array<string>(5).fill(page));
	expect(shared.map((s) => s.usedBy.join())).toEqual(users);
}

async function checkVisualReview(file: (name: string) => string) {
	const check = JSON.parse(await readFile(file('check.json'), 'utf8'));
	const sections = ['First panel', 'Second panel', 'Drafts heading', 'Draft field', 'Note list'];
	const names = ['ExamplePage', 'Message actions', ...sections, ...sharedParts];
	expect(check.visual?.map((r: { name: string }) => r.name)).toEqual(names);
	expect(check.visual.find((r: { name: string }) => r.name === 'Send button')).toMatchObject({
		// The first model fixes its own rejected pick on its second try, before a costlier model is asked.
		verdict: 'fixed',
		model: 'claude-haiku-5-5',
		image: 'shared-0.png',
		retries: []
	});
	expect(check.visual.every((r: { reason: string }) => r.reason.length > 0)).toBe(true);
}
