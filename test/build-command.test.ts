import { readFile, rm, writeFile, mkdir, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { runHarness } from './support/cli';
import { withTempRepo } from './support/temporary';
import { artboard, seedArtboard, seedApproval } from './support/build-plan-fixture';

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
			expect(result.shared[0]).toMatchObject({ name: 'Send button', designMatch: 'Action button' });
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
			await checkModelReceipts(file);
			await checkRetry(root, env);
			expect(JSON.parse(await readFile(file('check.json'), 'utf8'))).toMatchObject({
				passed: true,
				pictures: 5,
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
			await checkStale(root, env);
		}),
	90000
);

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
	expect(check.visual?.map((r: { name: string }) => r.name)).toEqual([
		'ExamplePage',
		'Message actions',
		'Send button',
		'Page title',
		'Unread count'
	]);
	expect(check.visual[2]).toMatchObject({
		verdict: 'fixed',
		model: 'claude-sonnet-5-5',
		image: 'shared-0.png'
	});
	expect(check.visual.every((r: { reason: string }) => r.reason.length > 0)).toBe(true);
}

async function checkCropBoundaries(file: (name: string) => string) {
	const read = async (name: string) => JSON.parse(await readFile(file(name), 'utf8'));
	const selection = await read('step-elements-0-1.json');
	expect(selection.inputs.images).toEqual([]);
	// A union that slices through neighbouring text is refused before any picture check.
	expect.soft(selection.validation).toMatch(/Unread count slices through: .*Unread\./);
	const ids = selection.output.items.flatMap((r: { ids: string[] }) => r.ids);
	expect(ids.every((id: string) => /^e\d+$/.test(id))).toBe(true);
	const inventory: string[] = selection.inputs.prompt.split('\n');
	const id = (tag: string) =>
		inventory.find((line) => line.includes('|' + tag + '|'))!.split('|')[0];
	const [, , , title, count] = (await read('check.json')).visual;
	// A title picked as its whole header strip is rejected for the neighbouring button, then cut tight.
	expect.soft(title).toMatchObject({ verdict: 'fixed', elementIds: [id('h1')] });
	expect.soft(title.priorFailures).toEqual(['extra: Also shows the Send button']);
	// A count the design draws as a bare number passes alone, without its label.
	expect.soft(count).toMatchObject({ verdict: 'OK', elementIds: [id('span')], priorFailures: [] });
	const first = await read('content-check-0.json');
	const kinds = first.failures.map(
		(f: { name: string; problem: string }) => f.name + ': ' + f.problem
	);
	expect.soft(kinds).toEqual(['Send button: empty', 'Page title: extra']);
	// A retry that grows beyond a crop rejected for extra content is refused before any picture check.
	expect
		.soft((await read('step-elements-1-1.json')).validation)
		.toContain('inside the rejected crop');
	const review: string = (await read('step-vision-check-0-0-1.json')).inputs.prompt;
	expect.soft(review).toContain('"contains":["h1: Inbox","button: Send"]');
	expect.soft(review).toContain('"contains":["span: 7"]');
	expect.soft(review).toContain('"i: m10"');
	expect.soft(review).not.toMatch(/\d+ more/);
}

async function checkRejectedCrop(
	root: string,
	env: Record<string, string>,
	{ flag, part, reason }: { flag: string; part: string; reason: string }
) {
	const dir = join(root, 'output/build-plans/ExamplePage');
	const previous = await readdir(dir);
	await writeFile(join(root, 'fixture-bin', flag), '1');
	const result = await runHarness(['plan', 'page', 'ExamplePage'], root, false, env);
	await rm(join(root, 'fixture-bin', flag));
	expect(result.stderr).toContain('Visual verification failed: ' + part);
	const [failed] = (await readdir(dir)).filter((name) => !previous.includes(name));
	const files = await readdir(join(dir, failed));
	expect(files).not.toContain('run.json');
	expect(files).not.toContain('plan.txt');
	const table = await readFile(join(dir, failed, 'crop-review.md'), 'utf8');
	expect(table).toContain('| ' + part + ' | rejected | ' + reason + ' |');
}
