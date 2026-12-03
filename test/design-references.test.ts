import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { withTempRepo } from './support/temporary';
import { dialogOver, pagesBehind } from './support/design-dialog-checks';
import { changeCases } from './support/design-change-cases';
import { seedReferences } from './support/design-reference-fixture';
import {
	checkCanvas,
	designPage,
	draw,
	refusals,
	seedOldScreen,
	seedSavedDesign,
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
			const step = (file: string) => readFile(join(root, result.run, file));
			expect(JSON.parse((await step('step-desktop-1.json')).toString()).inputs.images).toHaveLength(
				1
			);
			expect((await step('step-phone-1.png')).subarray(1, 4).toString()).toBe('PNG');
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
			const reasons = result.attempts.map((a: { reason?: string }) => a.reason ?? '');
			// A card filled another colour than the reference's card, where the card is.
			expect(reasons[0]).toContain("lacks the reference's fill rgb(200,220,250)");
			expect(reasons[1]).toContain('3 empty boxes stand where icons belong');
			expect(reasons[3]).toContain('"Needs you" touches "Delta"');
			expect(reasons[4]).toContain('"First row of text" lies under "Second row over it"');
		}),
	90000
);

test(
	'harness design page climbs when text runs out of its box',
	() =>
		withTempRepo(async ({ root }) => {
			const { result } = await draw(root, ['--model', 'sonnet'], 'SpillPage');
			expect(tried(result)).toEqual([
				'desktop sonnet passed',
				'phone sonnet check failed',
				'phone opus passed'
			]);
			expect(result.attempts[1].reason).toContain('"Caption cut by its box" spills');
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
			const sent = async (step: string) =>
				JSON.parse(await readFile(join(root, result.run, step), 'utf8')).inputs.images;
			const old = await sent('step-content-1.json');
			// A drawing model gets the style picture of its layout and the inventory as text, never
			// the old screen, and is told the picture sets the look only.
			for (const [i, step] of ['step-desktop-1.json', 'step-phone-1.json'].entries()) {
				expect(calls[1 + i * 2]).toMatchObject({ look: true, closely: false, inventory: true });
				expect(calls[1 + i * 2]).toMatchObject({ images: ['image/jpeg'], source: false });
				expect(await sent(step)).toHaveLength(1);
				expect(await sent(step)).not.toEqual(old);
			}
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
			expect(result.style.map((picture: { path: string }) => picture.path)).toEqual(style);
			expect(result.content.map((file: { path: string }) => file.path)).toEqual([
				'refs/OldQuota.png',
				'refs/QuotaDialog.svelte'
			]);
			const desktop = await readFile(join(root, 'designs/quota-dialog/Desktop.html'), 'utf8');
			expect(desktop).toContain('content="1440x1100"');
			expect(desktop).not.toContain('rgb(11,18,32)');
		}),
	90000
);

test(
	'harness design page takes its style from the approved designs saved in designs/pages',
	() =>
		withTempRepo(async (repo) => {
			const saved = await seedSavedDesign(repo);
			const content = await seedOldScreen(repo.root);
			const { result, calls } = await designPage(repo.root, 'QuotaDialog', [
				...content,
				'--model',
				'opus'
			]);
			expect(tried(result)).toEqual([
				'content opus passed',
				'desktop opus passed',
				'phone opus passed'
			]);
			expect(result.style.map((picture: { path: string }) => picture.path)).toEqual(saved);
			expect(calls[1]).toMatchObject({ width: '1440', images: ['image/jpeg'], look: true });
			expect(calls[2]).toMatchObject({ width: '390', images: ['image/jpeg'], look: true });
			expect(result.scores.phone.style).toBeGreaterThan(0.95);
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
