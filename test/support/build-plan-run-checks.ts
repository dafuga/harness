import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect } from 'vitest';
import { runHarness } from './cli';

export async function checkModelReceipts(file: (name: string) => string) {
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

export async function checkRetry(root: string, env: Record<string, string>) {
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
	// The wording step names an open dialog's surface and a meter's track and fill; a dialog's sheet lists it alone.
	expect(failed.inputs.prompt).toMatch(/a dialog surface[\s\S]*its track and fill alone/);
	expect(failed.inputs.prompt).toMatch(/^(?![\s\S]*Covered note)[\s\S]*Send dialog/);
	const missing = await runHarness(args, root, false, {
		...env,
		HARNESS_MODEL_STATUS_FILE: join(root, 'missing-table')
	});
	expect(missing.stderr).toContain('Missing planning model table');
	expect(missing.stderr).not.toContain('Plan model:');
}

export async function checkStale(root: string, env: Record<string, string>) {
	const m = join(root, 'designs/pages/ExamplePage.json'),
		record = JSON.parse(await readFile(m, 'utf8'));
	record.artboards[0].blob = '1'.repeat(40);
	await writeFile(m, JSON.stringify(record));
	const invalid = await runHarness(['build', 'page', 'ExamplePage', '--plan'], root, false, env);
	expect(invalid.stderr).toContain('design page ExamplePage first');
	expect(invalid.stderr).not.toContain('Plan model:');
}
