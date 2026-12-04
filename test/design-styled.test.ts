import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { withTempRepo } from './support/temporary';
import { seedReferences } from './support/design-reference-fixture';
import {
	checkStyledCalls,
	designPage,
	paths,
	reasons,
	seedOldScreen,
	seedSavedDesign,
	seedTemplateSource,
	tokenStyles,
	tried
} from './support/design-reference-run';

// Split from design-references.test.ts: the look comes from style pictures, the content from the
// screen as it is today.

test(
	'harness design page takes the look from style pictures and only the content from the old screen',
	() =>
		withTempRepo(async ({ root }) => {
			const style = await seedReferences(root, ['StyleDesktop.png', 'StylePhone.png']);
			const content = await seedOldScreen(root);
			const { result, calls } = await designPage(root, 'QuotaDialog', [
				...style.flatMap((picture) => ['--style', picture]),
				...content
			]);
			// Sonnet repeats its slip and climbs; Haiku, told the item its phone lacks, draws it on
			// its second try, so no dearer model is asked.
			expect(tried(result)).toEqual([
				'content haiku passed',
				'desktop sonnet check failed, check failed',
				'desktop opus passed',
				'phone haiku check failed, passed'
			]);
			const drawCalls = calls.filter((call) => !call.review);
			expect(
				drawCalls.slice(4).map(({ model, feedback }) => [model.split('-')[1], feedback])
			).toEqual([
				['haiku', false],
				['haiku', true]
			]);
			expect(result.costUsd).toBeCloseTo(0.35);
			// The old screen is read once, for what it holds: its picture and its source.
			expect(drawCalls[0]).toMatchObject({
				layout: 'content',
				images: ['image/jpeg'],
				source: true
			});
			expect(drawCalls[0].examples).toBe(false);
			await checkStyledCalls(root, result, drawCalls);
			// With no saved design the phone is given the desktop's :root tokens and defines none.
			expect(drawCalls.slice(1).map((call) => call.owned)).toEqual([
				false,
				false,
				false,
				true,
				true
			]);
			const [, phone] = await tokenStyles(root, 'quota-dialog');
			expect(phone).toContain('--card:rgb(200,220,250);--primary:#f3c33b}');
			// A drawing in the old screen's colours fails on style; one that drops an item on content.
			expect(reasons(result)[1]).toContain('0% of the drawing is in the colours of the style');
			expect(reasons(result)[3]).toContain('lacks 1 of 4 content items: "Resets on Monday"');
			// The passing drawings put their card elsewhere than the style picture, at their own height.
			expect(result.scores.desktop).toMatchObject({ contentShown: 4, contentItems: 4 });
			expect(result.scores.desktop.style).toBeGreaterThan(0.95);
			expect(result.scores.phone).toMatchObject({ contentShown: 4, contentItems: 4 });
			expect(result.inventory.items).toHaveLength(4);
			expect(paths(result.style)).toEqual(style);
			expect(paths(result.content)).toEqual(['refs/OldQuota.png', 'refs/QuotaDialog.svelte']);
			const desktop = await readFile(join(root, 'designs/quota-dialog/Desktop.html'), 'utf8');
			expect(desktop).toContain('content="1440x1100"');
			expect(desktop).not.toContain('rgb(11,18,32)');
		}),
	90000
);

test(
	'harness design page gives both layouts the colour tokens of the saved designs it takes its style from',
	() =>
		withTempRepo(async (repo) => {
			const saved = await seedSavedDesign(repo);
			const content = await seedOldScreen(repo.root);
			const asked = [...content, '--model', 'sonnet'];
			const { result, calls } = await designPage(repo.root, 'TokensPage', asked);
			expect(tried(result)).toEqual([
				'content sonnet passed',
				'desktop sonnet check failed, check failed',
				'desktop opus passed',
				'phone sonnet check failed, check failed',
				'phone opus passed'
			]);
			expect(reasons(result)[1]).toContain('redefines the design token --primary');
			expect(reasons(result)[3]).toContain('2 literal colours outside the design tokens: #755200');
			expect(paths(result.style)).toEqual(saved);
			const drawCalls = calls.filter((call) => !call.review);
			expect(drawCalls[1]).toMatchObject({ width: '1440', images: ['image/jpeg'], look: true });
			expect(drawCalls[4]).toMatchObject({ width: '390', images: ['image/jpeg'], owned: true });
			expect(result.scores.phone.style).toBeGreaterThan(0.95);
			// The primary button is one colour on both layouts: the saved design's, written by the tool.
			const [desktop, phone] = await tokenStyles(repo.root, 'tokens-page');
			expect(desktop).toContain('--primary:#f3c33b}');
			expect(phone).toBe(desktop);
		}),
	90000
);

test(
	'harness design page gives a screen known from source alone example values, never placeholders',
	() =>
		withTempRepo(async ({ root }) => {
			const style = await seedReferences(root, ['StyleDesktop.png', 'StylePhone.png']);
			const { result, calls } = await designPage(root, 'ComputerDetail', [
				...style.flatMap((picture) => ['--style', picture]),
				...(await seedTemplateSource(root)),
				...['--model', 'haiku']
			]);
			// Each refusal is answered on the same model's second try; nothing climbs.
			expect(tried(result)).toEqual([
				'content haiku check failed, passed',
				'desktop haiku check failed, passed',
				'phone haiku passed'
			]);
			// With no picture of the screen, its reader is asked for example values.
			expect(calls[0]).toMatchObject({ layout: 'content', images: [], examples: true });
			expect(reasons(result)[0]).toContain(
				'3 of 4 content items hold a placeholder: "{computer name}"; "CPU {cpu}% / {cpu target}% target"; "[plan title]"'
			);
			const example = ['Mac Studio', 'CPU 42% / 80% target', 'Ship the release', 'Stop session'];
			expect(result.inventory.items.map((item: { text: string }) => item.text)).toEqual(example);
			// A drawing must show those values and no slot of its own.
			expect(reasons(result)[1]).toContain('shows 1 placeholder: "{origin}"');
			expect(result.scores.desktop).toMatchObject({ contentShown: 4, contentItems: 4 });
			expect(result.scores.phone).toMatchObject({ contentShown: 4, contentItems: 4 });
			for (const board of ['Desktop.html', 'Phone.html']) {
				const html = await readFile(join(root, 'designs/computer-detail', board), 'utf8');
				for (const text of example) expect(html).toContain('<p>' + text + '</p>');
				expect(html.slice(html.indexOf('<body'))).not.toMatch(/[{}[\]]/);
			}
			expect(result.costUsd).toBeCloseTo(0.07);
		}),
	150000
);
