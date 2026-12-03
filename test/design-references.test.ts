import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { withTempRepo } from './support/temporary';
import { dialogOver, pagesBehind } from './support/design-dialog-checks';
import { changeCases } from './support/design-change-cases';
import { seedReferences } from './support/design-reference-fixture';
import {
	checkCanvas,
	checkStyledCalls,
	designPage,
	draw,
	paths,
	reasons,
	refusals,
	seedOldScreen,
	seedSavedDesign,
	sentImages,
	stepIsPng,
	tokenStyles,
	tried
} from './support/design-reference-run';

test(
	'harness design page draws desktop and phone artboards from reference pictures, cheapest proven model first',
	() =>
		withTempRepo(async ({ root }) => {
			const { result, calls } = await draw(root);
			// A provider request made after the browser closed in this process never arrives.
			expect(calls.map((call) => call.browser)).toEqual([true, true, true, true, true]);
			for (const call of calls)
				expect(call).toMatchObject({ page: true, tokens: true, partial: true });
			// Each layout is drawn from its own picture, at that picture's size.
			expect(calls[0]).toMatchObject({ size: '1440x960', images: ['image/jpeg'] });
			expect(calls[2]).toMatchObject({ size: '390x844', images: ['image/jpeg'] });
			expect(result).toMatchObject({ mode: 'design', status: 'review', canvas: 'example-page' });
			// A light reference drawn dark, or a call that ends without a result, climbs a rung.
			expect(tried(result)).toEqual([
				'desktop sonnet check failed',
				'desktop opus passed',
				'phone haiku check failed',
				'phone sonnet call failed',
				'phone opus passed'
			]);
			expect(result.attempts[0].reason).toContain('not in the colours of the reference');
			expect(result.attempts[3].reason).toContain('did not produce a structured result');
			expect(result.costUsd).toBeCloseTo(0.46);
			await checkCanvas(root, result);
			const sent = await readFile(join(root, result.run, 'reference-desktop-0.jpg'));
			expect([...sent.subarray(0, 2)]).toEqual([0xff, 0xd8]);
		}),
	90000
);
test.each(pagesBehind)('harness design page draws a dialog over %s', dialogOver, 180000);

test(
	'harness design page starts at the asked model and climbs when a drawn artboard fails a check',
	() =>
		withTempRepo(async ({ root }) => {
			const { result, calls } = await draw(root, ['--model', 'haiku']);
			expect(tried(result)).toEqual([
				'desktop haiku check failed',
				'desktop sonnet check failed',
				'desktop opus passed',
				'phone haiku check failed',
				'phone sonnet call failed',
				'phone opus passed'
			]);
			expect(result.attempts[0].reason).toContain('script');
			expect(result.attempts[3].reason).toContain('wider than the 390px artboard');
			expect(calls.map((call) => call.feedback)).toEqual([false, true, true, false, true, true]);
			expect(result.costUsd).toBeCloseTo(0.47);
			expect(await sentImages(root, result, 'step-desktop-1.json')).toHaveLength(1);
			expect(await stepIsPng(root, result, 'step-phone-1.png')).toBe(true);
			await checkCanvas(root, result);
		}),
	90000
);

test(
	'harness design page climbs when a region of the drawing differs from its reference',
	() =>
		withTempRepo(async ({ root }) => {
			const { result } = await draw(root, ['--model', 'haiku'], 'RegionsPage');
			expect(tried(result)).toEqual([
				'desktop haiku check failed',
				'desktop sonnet check failed',
				'desktop opus passed',
				'phone haiku check failed',
				'phone sonnet check failed',
				'phone opus passed'
			]);
			// A card filled another colour than the reference's card, where the card is.
			expect(reasons(result)[0]).toContain("lacks the reference's fill rgb(200,220,250)");
			expect(reasons(result)[1]).toContain('3 empty boxes stand where icons belong');
			expect(reasons(result)[3]).toContain('"Needs you" touches "Delta"');
			expect(reasons(result)[4]).toContain('"First row of text" lies under "Second row over it"');
		}),
	90000
);

test(
	'harness design page climbs when a drawing uses a property it never defines or text runs out of its box',
	() =>
		withTempRepo(async ({ root }) => {
			const { result } = await draw(root, ['--model', 'haiku'], 'SpillPage');
			expect(tried(result)).toEqual([
				'desktop haiku check failed',
				'desktop sonnet passed',
				'phone haiku check failed',
				'phone sonnet check failed',
				'phone opus passed'
			]);
			expect(reasons(result)[0]).toContain('never defines --hx-radius, --hx-space-16');
			expect(reasons(result)[2]).toContain('never defines --hx-font-family-body');
			expect(reasons(result)[3]).toContain('"Caption cut by its box" spills');
		}),
	90000
);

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
			expect(tried(result)).toEqual([
				'content haiku passed',
				'desktop sonnet check failed',
				'desktop opus passed',
				'phone haiku check failed',
				'phone sonnet passed'
			]);
			// The old screen is read once, for what it holds: its picture and its source.
			expect(calls[0]).toMatchObject({ layout: 'content', images: ['image/jpeg'], source: true });
			await checkStyledCalls(root, result, calls);
			// With no saved design the phone is given the desktop's :root tokens and defines none.
			expect(calls.slice(1).map((call) => call.owned)).toEqual([false, false, true, true]);
			const [, phone] = await tokenStyles(root, 'quota-dialog');
			expect(phone).toContain('--card:rgb(200,220,250);--primary:#f3c33b}');
			// A drawing in the old screen's colours fails on style; one that drops an item on content.
			expect(result.attempts[1].reason).toContain(
				'0% of the drawing is in the colours of the style'
			);
			expect(result.attempts[3].reason).toContain('lacks 1 of 4 content items: "Resets on Monday"');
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
				'desktop sonnet check failed',
				'desktop opus passed',
				'phone sonnet check failed',
				'phone opus passed'
			]);
			expect(reasons(result)[1]).toContain('redefines the design token --primary');
			expect(reasons(result)[3]).toContain('2 literal colours outside the design tokens: #755200');
			expect(paths(result.style)).toEqual(saved);
			expect(calls[1]).toMatchObject({ width: '1440', images: ['image/jpeg'], look: true });
			expect(calls[3]).toMatchObject({ width: '390', images: ['image/jpeg'], owned: true });
			expect(result.scores.phone.style).toBeGreaterThan(0.95);
			// The primary button is one colour on both layouts: the saved design's, written by the tool.
			const [desktop, phone] = await tokenStyles(repo.root, 'tokens-page');
			expect(desktop).toContain('--primary:#f3c33b}');
			expect(phone).toBe(desktop);
		}),
	90000
);

test(
	'harness design page refuses a wrong reference, style, content or model before any model call',
	() =>
		withTempRepo(async ({ root }) => {
			const refused = await refusals(root);
			expect(await refused(['--reference', 'refs/none.png'])).toContain(
				'Reference picture refs/none.png'
			);
			const [text, picture] = await seedReferences(root, ['notes.png', 'ExampleDesktop.png']);
			await writeFile(join(root, text), 'not a picture');
			expect(await refused(['--reference', text])).toContain('is not a PNG');
			expect(await refused(['--reference', picture, '--model', 'gemini'])).toContain(
				'--model takes haiku, sonnet or opus'
			);
			const content = ['--content', picture];
			expect(await refused(['--style', picture])).toContain('--style needs --content');
			expect(await refused(['--content', 'refs/none.svelte'])).toContain(
				'Content file refs/none.svelte could not be read'
			);
			expect(await refused(content)).toContain('No approved design is saved in designs/pages');
			expect(await refused([...content, '--style', 'NoSuchPage'])).toContain(
				'No approved design is available for NoSuchPage'
			);
			expect(await refused([...content, '--reference', picture])).toContain(
				'--reference redraws its pictures'
			);
			await expect(readFile(join(root, 'fixture-bin/calls.log'))).rejects.toThrow();
		}),
	60000
);
for (const [title, run, limit] of changeCases) test(title, () => withTempRepo(run), limit);
