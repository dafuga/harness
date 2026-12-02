import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { runHarness } from './support/cli';
import { withTempRepo } from './support/temporary';
import { referenceProviders, seedReferences } from './support/design-reference-fixture';

const page = 'ExamplePage';

test(
	'harness design page draws desktop and phone artboards from reference pictures, cheapest model first',
	() =>
		withTempRepo(async ({ root }) => {
			const env = await referenceProviders(root);
			const refs = await seedReferences(root, ['ExampleDesktop.png', 'ExamplePhone.png']);
			const args = ['design', 'page', page, '--budget-usd', '1', '--json'];
			const run = await runHarness(
				[...args, ...refs.flatMap((ref) => ['--reference', ref])],
				root,
				true,
				env
			);
			const result = JSON.parse(run.stdout);
			expect(result).toMatchObject({ mode: 'design', status: 'review', canvas: 'example-page' });
			expect(result.attempts.map((a: { model: string }) => a.model)).toEqual([
				'claude-haiku-5-5',
				'claude-sonnet-5-5',
				'claude-haiku-5-5'
			]);
			expect(result.attempts.map((a: { stage: string }) => a.stage)).toEqual([
				'desktop',
				'desktop',
				'phone'
			]);
			expect(result.costUsd).toBeCloseTo(0.07);
			await checkCalls(root);
			await checkCanvas(root, result);
			const failed = JSON.parse(
				await readFile(join(root, result.run, 'step-desktop-1.json'), 'utf8')
			);
			expect(failed.validation).toContain('script');
			expect(failed.inputs.images).toHaveLength(2);
			const sent = await readFile(join(root, result.run, 'reference-1.jpg'));
			expect([...sent.subarray(0, 2)]).toEqual([0xff, 0xd8]);
		}),
	60000
);

test(
	'harness design page refuses a reference that is not a picture before any model call',
	() =>
		withTempRepo(async ({ root }) => {
			const env = await referenceProviders(root);
			const missing = await runHarness(
				['design', 'page', page, '--reference', 'refs/none.png'],
				root,
				false,
				env
			);
			expect(missing.stderr).toContain('Reference picture refs/none.png');
			const [text] = await seedReferences(root, ['notes.png']);
			await writeFile(join(root, text), 'not a picture');
			const wrong = await runHarness(
				['design', 'page', page, '--reference', text],
				root,
				false,
				env
			);
			expect(wrong.stderr).toContain('is not a PNG');
			await expect(readFile(join(root, 'fixture-bin/calls.log'))).rejects.toThrow();
		}),
	30000
);

async function checkCalls(root: string) {
	const calls = (await readFile(join(root, 'fixture-bin/calls.log'), 'utf8'))
		.trim()
		.split('\n')
		.map((line) => JSON.parse(line));
	expect(calls).toHaveLength(3);
	for (const call of calls)
		expect(call).toMatchObject({
			images: ['image/jpeg', 'image/jpeg'],
			page: true,
			tokens: true,
			partial: true
		});
}

async function checkCanvas(root: string, result: { pictures: string[]; artboards: unknown[] }) {
	const canvas = JSON.parse(await readFile(join(root, 'designs/example-page/canvas.json'), 'utf8'));
	expect(canvas.artboards).toEqual([
		{ file: 'Desktop.html', title: 'Example: desktop' },
		{ file: 'Phone.html', title: 'Example: phone' }
	]);
	const desktop = await readFile(join(root, 'designs/example-page/Desktop.html'), 'utf8');
	expect(desktop).toContain('content="1440x900"');
	expect(desktop).not.toContain('<script');
	expect(result.artboards).toHaveLength(2);
	expect(result.pictures).toHaveLength(2);
	for (const picture of result.pictures)
		expect((await readFile(join(root, picture))).subarray(1, 4).toString()).toBe('PNG');
}
