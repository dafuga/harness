import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { runHarness } from './support/cli';
import { withTempRepo } from './support/temporary';
import { referenceProviders, seedReferences } from './support/design-reference-fixture';

const page = 'ExamplePage';
const tried = (result: { attempts: { stage: string; model: string; outcome: string }[] }) =>
	result.attempts.map((a) => [a.stage, a.model.split('-')[1], a.outcome].join(' '));

async function draw(root: string, extra: string[] = [], name = page) {
	const env = await referenceProviders(root);
	const refs = await seedReferences(root, ['ExampleDesktop.png', 'ExamplePhone.png']);
	const args = ['design', 'page', name, '--budget-usd', '1', '--json', ...extra];
	const run = await runHarness(
		[...args, ...refs.flatMap((ref) => ['--reference', ref])],
		root,
		true,
		env
	);
	const calls = (await readFile(join(root, 'fixture-bin/calls.log'), 'utf8'))
		.trim()
		.split('\n')
		.map((line) => JSON.parse(line));
	return { result: JSON.parse(run.stdout), calls };
}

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
	'harness design page refuses a wrong reference or model before any model call',
	() =>
		withTempRepo(async ({ root }) => {
			const env = await referenceProviders(root);
			const refused = async (args: string[]) =>
				(await runHarness(['design', 'page', page, ...args], root, false, env)).stderr;
			expect(await refused(['--reference', 'refs/none.png'])).toContain(
				'Reference picture refs/none.png'
			);
			const [text, picture] = await seedReferences(root, ['notes.png', 'ExampleDesktop.png']);
			await writeFile(join(root, text), 'not a picture');
			expect(await refused(['--reference', text])).toContain('is not a PNG');
			expect(await refused(['--reference', picture, '--model', 'gemini'])).toContain(
				'--model takes haiku, sonnet or opus'
			);
			await expect(readFile(join(root, 'fixture-bin/calls.log'))).rejects.toThrow();
		}),
	30000
);

async function checkCanvas(root: string, result: { pictures: string[]; artboards: unknown[] }) {
	const canvas = JSON.parse(await readFile(join(root, 'designs/example-page/canvas.json'), 'utf8'));
	expect(canvas.artboards).toEqual([
		{ file: 'Desktop.html', title: 'Example: desktop' },
		{ file: 'Phone.html', title: 'Example: phone' }
	]);
	const desktop = await readFile(join(root, 'designs/example-page/Desktop.html'), 'utf8');
	expect(desktop).toContain('content="1440x960"');
	expect(desktop).not.toContain('<script');
	const phone = await readFile(join(root, 'designs/example-page/Phone.html'), 'utf8');
	expect(phone).not.toContain('width:900px');
	expect(result.artboards).toHaveLength(2);
	expect(result.pictures).toHaveLength(2);
	for (const picture of result.pictures)
		expect((await readFile(join(root, picture))).subarray(1, 4).toString()).toBe('PNG');
}
