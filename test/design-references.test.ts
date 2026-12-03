import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { withTempRepo } from './support/temporary';
import { designPageCases } from './support/design-check-cases';
import { seedReferences } from './support/design-reference-fixture';
import {
	checkCanvas,
	draw,
	reasons,
	refusals,
	stepIsPng,
	tried
} from './support/design-reference-run';

test(
	'harness design page draws desktop and phone artboards from reference pictures, cheapest proven model first',
	() =>
		withTempRepo(async ({ root }) => {
			const { result, calls } = await draw(root);
			const drawCalls = calls.filter((call) => !call.review);
			// A provider request made after the browser closed in this process never arrives.
			expect(calls.map((call) => call.browser)).toEqual(calls.map(() => true));
			expect(drawCalls).toHaveLength(8);
			for (const call of drawCalls)
				expect(call).toMatchObject({ page: true, tokens: true, partial: true });
			// Each layout is drawn from its own picture, at that picture's size.
			expect(drawCalls[0]).toMatchObject({ size: '1440x960', images: ['image/jpeg'] });
			expect(drawCalls[3]).toMatchObject({ size: '390x844', images: ['image/jpeg'] });
			expect(result).toMatchObject({ mode: 'design', status: 'review', canvas: 'example-page' });
			// A light reference drawn dark, or a call that ends without a result, is tried once more
			// on the same model and only then climbs a rung.
			expect(tried(result)).toEqual([
				'desktop sonnet check failed, check failed',
				'desktop opus passed',
				'phone haiku check failed, check failed',
				'phone sonnet call failed, call failed',
				'phone opus passed'
			]);
			expect(reasons(result)[0]).toContain('not in the colours of the reference');
			expect(reasons(result)[3]).toContain('did not produce a structured result');
			// The receipt numbers the calls of a layout and the tries of each model.
			expect(result.attempts.slice(0, 3)).toMatchObject([
				{ attempt: 1, try: 1 },
				{ attempt: 2, try: 2, reason: result.attempts[0].reason },
				{ attempt: 3, try: 1, outcome: 'passed' }
			]);
			expect(result.costUsd).toBeCloseTo(0.54);
			await checkCanvas(root, result);
			const sent = await readFile(join(root, result.run, 'reference-desktop-0.jpg'));
			expect([...sent.subarray(0, 2)]).toEqual([0xff, 0xd8]);
		}),
	150000
);

test(
	'harness design page starts at the asked model and climbs when a drawn artboard fails a check',
	() =>
		withTempRepo(async ({ root }) => {
			const { result, calls } = await draw(root, ['--model', 'haiku']);
			expect(tried(result)).toEqual([
				'desktop haiku check failed, check failed',
				'desktop sonnet check failed, check failed',
				'desktop opus passed',
				'phone haiku check failed, check failed',
				'phone sonnet call failed, call failed',
				'phone opus passed'
			]);
			expect(reasons(result)[0]).toContain('script');
			expect(reasons(result)[3]).toContain('wider than the 390px artboard');
			// Every call after the first failed check of its layout is told that measured failure.
			expect(calls.filter((call) => !call.review).map((call) => call.feedback)).toEqual([
				...[false, true, true, true, true],
				...[false, true, true, true, true]
			]);
			expect(result.costUsd).toBeCloseTo(0.56);
			expect(await stepIsPng(root, result, 'step-phone-2.png')).toBe(true);
			await checkCanvas(root, result);
		}),
	150000
);

test(
	'harness design page climbs when a region of the drawing differs from its reference',
	() =>
		withTempRepo(async ({ root }) => {
			const { result } = await draw(root, ['--model', 'haiku'], 'RegionsPage');
			expect(tried(result)).toEqual([
				'desktop haiku check failed, check failed',
				'desktop sonnet check failed, check failed',
				'desktop opus passed',
				'phone haiku check failed, check failed',
				'phone sonnet check failed, check failed',
				'phone opus passed'
			]);
			// A card filled another colour than the reference's card, where the card is.
			expect(reasons(result)[0]).toContain("lacks the reference's fill rgb(200,220,250)");
			expect(reasons(result)[1]).toContain('3 empty boxes stand where icons belong');
			expect(reasons(result)[3]).toContain('"Needs you" touches "Delta"');
			expect(reasons(result)[4]).toContain('"First row of text" lies under "Second row over it"');
		}),
	150000
);

test(
	'harness design page climbs when a drawing uses a property it never defines or text runs out of its box',
	() =>
		withTempRepo(async ({ root }) => {
			const { result } = await draw(root, ['--model', 'haiku'], 'SpillPage');
			expect(tried(result)).toEqual([
				'desktop haiku check failed, check failed',
				'desktop sonnet passed',
				'phone haiku check failed, check failed',
				'phone sonnet check failed, check failed',
				'phone opus passed'
			]);
			expect(reasons(result)[0]).toContain('never defines --hx-radius, --hx-space-16');
			expect(reasons(result)[2]).toContain('never defines --hx-font-family-body');
			expect(reasons(result)[3]).toContain('"Caption cut by its box" spills');
		}),
	150000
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

test.each(designPageCases)('harness design page %s', (_, run) => withTempRepo(run), 90000);
