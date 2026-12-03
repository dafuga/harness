import { readFile, rm, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { runHarness } from './support/cli';
import { withTempRepo } from './support/temporary';
import {
	artboard,
	seedArtboard,
	seedApproval,
	seedNoteApproval
} from './support/build-plan-fixture';
import {
	checkAutomaticRetry,
	checkCropBoundaries,
	checkRejectedCrop,
	checkSeparatePieces
} from './support/build-plan-crop-checks';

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
			expect(result.sourceRevision).toBeUndefined();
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
				pictures: 17,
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

// The shared parts of the example page, in the order the first model lists them.
const sharedParts = [
	'Send button',
	'Page title',
	'Unread count',
	'Message actions component',
	'Draft list',
	'Send progress bar',
	'Draft card',
	'Draft tag',
	'Draft chip',
	'Panel frame',
	'Drafts block'
];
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
	users.push(...Array<string>(5).fill(page), 'First panel', page);
	expect(shared.map((s) => s.usedBy.join())).toEqual(users);
}

async function checkModelReceipts(file: (name: string) => string) {
	for (const stage of ['data', 'main', 'shared']) {
		const receipt = JSON.parse(await readFile(file('step-' + stage + '-1.json'), 'utf8'));
		expect(receipt.validation).toBe('passed');
		expect(receipt.inputs.images.length).toBe(0);
		expect(receipt.measurement).toMatchObject({
			stage,
			model: 'claude-haiku-5-5',
			attempt: 1,
			costUsd: 0
		});
	}
}

async function checkRetry(root: string, env: Record<string, string>) {
	await writeFile(join(root, 'fixture-bin', 'retry-shared'), '1');
	const args = ['plan', 'page', 'ExamplePage', '--json'];
	const run = JSON.parse(
		(await runHarness(args, root, true, { ...env, HARNESS_TEST_RETRY_SHARED: '1' })).stdout
	);
	expect(
		run.generation.steps
			.filter((s: { stage: string }) => ['data', 'main', 'shared'].includes(s.stage))
			.map((s: { stage: string; model: string }) => [s.stage, s.model])
	).toEqual([
		['data', 'claude-haiku-5-5'],
		['main', 'claude-haiku-5-5'],
		['shared', 'claude-haiku-5-5'],
		['shared', 'claude-sonnet-5-5']
	]);
	const failed = JSON.parse(
		await readFile(join(root, run.imageFolder, 'step-shared-1.json'), 'utf8')
	);
	expect(failed.validation).toContain('validation failure');
	// A meter is worded as its track and fill, and a sheet with a dialog open lists that dialog alone.
	expect(failed.inputs.prompt).toContain('a meter, described as its track and fill alone');
	expect(failed.inputs.prompt).toContain('Send dialog');
	expect(failed.inputs.prompt).not.toContain('Covered note');
	const missing = await runHarness(args, root, false, {
		...env,
		HARNESS_MODEL_STATUS_FILE: join(root, 'missing-table')
	});
	expect(missing.stderr).toContain('Missing planning model table');
	expect(missing.stderr).not.toContain('Plan model:');
}

async function checkStale(root: string, env: Record<string, string>) {
	const m = join(root, 'designs/pages/ExamplePage.json'),
		record = JSON.parse(await readFile(m, 'utf8'));
	record.artboards[0].blob = '1'.repeat(40);
	await writeFile(m, JSON.stringify(record));
	const invalid = await runHarness(['build', 'page', 'ExamplePage', '--plan'], root, false, env);
	expect(invalid.stderr).toContain('design page ExamplePage first');
	expect(invalid.stderr).not.toContain('Plan model:');
}

async function checkVisualReview(file: (name: string) => string) {
	const check = JSON.parse(await readFile(file('check.json'), 'utf8'));
	const sections = ['First panel', 'Second panel', 'Drafts heading', 'Draft field'];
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
