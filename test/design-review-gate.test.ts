import { access, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { runHarness } from './support/cli';
import { referenceProviders, seedReferences } from './support/design-reference-fixture';
import {
	designPage,
	seedOldScreen,
	seedSavedDesign,
	seedTemplateSource,
	sentImages,
	tried
} from './support/design-reference-run';
import { withTempRepo } from './support/temporary';

const readStep = async (root: string, run: string, file: string) =>
	JSON.parse(await readFile(join(root, run, file), 'utf8'));

async function checkReviewSteps(root: string, run: string) {
	const desk1 = await readStep(root, run, 'step-desktop-1.json');
	expect(desk1.inputs.prompt).toContain('compact summary');
	expect(desk1.inputs.prompt).toContain('2 to 4 column');
	expect(desk1.inputs.prompt).toContain('app navigation');
	const desk2 = await readStep(root, run, 'step-desktop-2.json');
	expect(desk2.inputs.prompt).toContain('review failed: no-banner:');
	const revDesk = await readStep(root, run, 'step-review-desktop-1.json');
	expect(revDesk.inputs.images).toHaveLength(2);
	expect(revDesk.inputs.prompt).toContain('- navigation-present:');
	expect(revDesk.inputs.prompt).toContain('- options-grid:');
	expect(revDesk.inputs.prompt).not.toContain('- matches-desktop:');
	const revPhone = await readStep(root, run, 'step-review-phone-1.json');
	expect(revPhone.inputs.images).toHaveLength(2);
	expect(revPhone.inputs.prompt).toContain('- matches-desktop:');
	expect(revPhone.inputs.prompt).not.toContain('- options-grid:');
	expect(revPhone.inputs.prompt).not.toContain('- navigation-present:');
}

test(
	'harness design page puts design-patterns rules in drawing prompts and redraws when Haiku and Sonnet fail review',
	() =>
		withTempRepo(async ({ root }) => {
			const style = await seedReferences(root, ['StyleDesktop.png', 'StylePhone.png']);
			const content = await seedOldScreen(root);
			const { result } = await designPage(root, 'ReviewGatePage', [
				...style.flatMap((picture) => ['--style', picture]),
				...content,
				...['--model', 'haiku']
			]);
			expect(result.status).toBe('review');
			// Haiku desktop try 1 fails review (Haiku -> Sonnet confirms), redraws on try 2 with the
			// review failure in its prompt, and passes review on Haiku without climbing to Sonnet.
			expect(tried(result)).toEqual([
				'content haiku passed',
				'desktop haiku check failed, passed',
				'phone haiku passed'
			]);
			expect(result.attempts[1].reason).toContain('review failed: no-banner:');
			expect(result.attempts[1].reason).toContain('no-empty-region:');
			await checkReviewSteps(root, result.run);
			expect(
				result.reviews.map((r: { layout: string; model: string; verdict: string }) => [
					r.layout,
					r.model.split('-')[1],
					r.verdict
				])
			).toEqual([
				['desktop', 'haiku', 'failed'],
				['desktop', 'sonnet', 'failed'],
				['desktop', 'haiku', 'passed'],
				['phone', 'haiku', 'passed']
			]);
			expect(result.reviews[1].failed.map((f: { id: string }) => f.id)).toEqual([
				'no-banner',
				'no-empty-region'
			]);
			// Total cost includes drawing (0.04) + reviews (0.01 + 0.05 + 0.01 + 0.01 = 0.08).
			expect(result.costUsd).toBeCloseTo(0.12);
		}),
	120000
);

test(
	'harness design page lets Sonnet overrule a Haiku false alarm and blocks when review never passes',
	() =>
		withTempRepo(async ({ root }) => {
			const style = await seedReferences(root, ['StyleDesktop.png', 'StylePhone.png']);
			const content = await seedOldScreen(root);
			const styledArgs = [...style.flatMap((picture) => ['--style', picture]), ...content];
			// Haiku false alarm overruled by Sonnet: accepted on try 1 without redrawing.
			const over = await designPage(root, 'ReviewOverridePage', [
				...styledArgs,
				'--model',
				'haiku'
			]);
			expect(over.result.status).toBe('review');
			expect(tried(over.result)).toEqual([
				'content haiku passed',
				'desktop haiku passed',
				'phone haiku passed'
			]);
			expect(
				over.result.reviews.map((r: { layout: string; model: string; verdict: string }) => [
					r.layout,
					r.model.split('-')[1],
					r.verdict
				])
			).toEqual([
				['desktop', 'haiku', 'failed'],
				['desktop', 'sonnet', 'passed'],
				['phone', 'haiku', 'passed']
			]);
			// Persistent review failure across all tries ends blocked (exit 1) and writes no canvas.
			const env = await referenceProviders(root);
			const blocked = await runHarness(
				[
					'design',
					'page',
					'ReviewBlockedPage',
					'--budget-usd',
					'2',
					'--json',
					'--model',
					'opus',
					...styledArgs
				],
				root,
				false,
				env
			);
			expect(blocked.exitCode).toBe(1);
			const receipt = JSON.parse(blocked.stdout);
			expect(receipt.status).toBe('blocked');
			expect(receipt.reason).toContain('review failed: options-grid:');
			expect(receipt.reviews).toHaveLength(4);
			await expect(
				access(join(root, 'designs/review-blocked-page/Desktop.html'))
			).rejects.toThrow();
		}),
	150000
);

test(
	'harness design page omits sidebar review on dialogs and forbids angle-bracket placeholders in source inventories',
	() =>
		withTempRepo(async (repo) => {
			const { root } = repo;
			await seedSavedDesign(repo);
			const content = await seedOldScreen(root);
			const { result } = await designPage(root, 'ForcedQuotaDialog', [
				...content,
				...['--over', 'HubTasksPage', '--model', 'opus']
			]);
			const revDesk = await readStep(root, result.run, 'step-review-desktop-1.json');
			expect(revDesk.inputs.prompt).not.toContain('- navigation-present:');
			expect(await sentImages(root, result, 'step-review-desktop-1.json')).toHaveLength(1);
			const style = await seedReferences(root, ['StyleDesktop.png', 'StylePhone.png']);
			const srcRun = await designPage(root, 'ComputerDetail', [
				...style.flatMap((picture) => ['--style', picture]),
				...(await seedTemplateSource(root)),
				...['--model', 'haiku']
			]);
			const inv = await readStep(root, srcRun.result.run, 'step-content-1.json');
			expect(inv.inputs.prompt).toContain('angle brackets');
		}),
	150000
);

test(
	'harness design page refuses fixture names, repeated timestamps and filler hashes in inventories, drawings and review',
	() =>
		withTempRepo(async ({ root }) => {
			const style = await seedReferences(root, ['StyleDesktop.png', 'StylePhone.png']);
			const content = await seedOldScreen(root);
			const { result } = await designPage(root, 'FixtureContentPage', [
				...style.flatMap((picture) => ['--style', picture]),
				...content,
				...['--model', 'haiku']
			]);
			expect(result.status).toBe('review');
			// Even with a --content screenshot, fixture content in inventory and drawings is refused and retried.
			expect(tried(result)).toEqual([
				'content haiku check failed, passed',
				'desktop haiku check failed, passed',
				'phone haiku passed'
			]);
			expect(result.attempts[0].reason).toContain('fixture content');
			expect(result.attempts[2].reason).toContain('fixture content');
			const inv = await readStep(root, result.run, 'step-content-1.json');
			expect(inv.inputs.prompt).toContain('synthetic-');
			expect(inv.inputs.prompt).toContain('Alpha');
			const revDesk = await readStep(root, result.run, 'step-review-desktop-1.json');
			expect(revDesk.inputs.prompt).toContain('- no-fixture-content:');
			expect(revDesk.inputs.prompt).toContain('Alpha');
			const desktop = await readFile(
				join(root, 'designs/fixture-content-page/Desktop.html'),
				'utf8'
			);
			expect(desktop).not.toContain('synthetic-');
			expect(desktop).not.toContain('Alpha');
			expect(desktop).not.toContain('aaaaaa');
			expect(desktop).not.toContain('20 Nov, 10:00');
		}),
	120000
);
