import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect } from 'vitest';
import { runHarness } from './cli';

export async function checkRetry(root: string, env: Record<string, string>) {
	// The first plan is over: fail on a command it awaited synchronously before more plans run.
	await checkNoSynchronousCommands(root);
	await writeFile(join(root, 'fixture-bin', 'retry-shared'), '1');
	const args = ['plan', 'page', 'ExamplePage', '--json'];
	const run = JSON.parse(
		(await runHarness(args, root, true, { ...env, HARNESS_TEST_RETRY_SHARED: '1' })).stdout
	);
	expect(
		run.generation.steps
			.filter((s: { stage: string }) => ['data', 'main', 'shared'].includes(s.stage))
			.map((s: { stage: string; model: string; try?: number }) => [s.stage, s.model, s.try])
	).toEqual([
		['data', 'claude-haiku-5-5', 1],
		['main', 'claude-haiku-5-5', 1],
		['shared', 'claude-haiku-5-5', 1],
		['shared', 'claude-haiku-5-5', 2],
		['shared', 'claude-sonnet-5-5', 1]
	]);
	// When Haiku fixes a measured validation failure on its second try, planning stays on Haiku without escalating.
	const secondPick = JSON.parse(
		await readFile(join(root, run.imageFolder, 'step-elements-0-2.json'), 'utf8')
	);
	expect(secondPick.validation).toBe('passed');
	expect(secondPick.measurement).toMatchObject({
		stage: 'elements-0',
		model: 'claude-haiku-5-5',
		attempt: 2,
		try: 2
	});
	// The vision reviewer is told a visible label reading the part's own name belongs to it and is never extra.
	const review = JSON.parse(
		await readFile(join(root, run.imageFolder, 'step-vision-check-0-0-1.json'), 'utf8')
	);
	expect(review.inputs.prompt).toContain("reading the part's own name belongs to the part");
	await checkSavedArtboardRender(root, run);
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
	// Every plan this test ran is over, the retried and the rejected ones included.
	await checkNoSynchronousCommands(root);
	const m = join(root, 'designs/pages/ExamplePage.json'),
		record = JSON.parse(await readFile(m, 'utf8'));
	record.artboards[0].blob = '1'.repeat(40);
	await writeFile(m, JSON.stringify(record));
	const invalid = await runHarness(['build', 'page', 'ExamplePage', '--plan'], root, false, env);
	expect(invalid.stderr).toContain('design page ExamplePage first');
	expect(invalid.stderr).not.toContain('Plan model:');
}

/**
 * Under Bun, the runtime of the CLI, a command awaited synchronously inside an event-loop
 * callback makes the runtime miss the exit or the output end of other running commands, and the
 * plan waits on them forever. Every plan process started in this repository from now on lists
 * the synchronous commands it starts, beginning with one of the watcher's own.
 */
export async function watchSynchronousCommands(root: string) {
	const watcher = [
		"if (process.argv.includes('plan')) {",
		"\tconst { appendFileSync } = require('node:fs');",
		'\tconst real = Bun.spawnSync;',
		'\tBun.spawnSync = function (...args) {',
		"\t\tconst name = String((args[0]?.cmd ?? args[0])[0]).split('/').pop();",
		"\t\tappendFileSync(__dirname + '/synchronous-commands.log', name + '\\n');",
		'\t\treturn real.apply(this, args);',
		'\t};',
		"\trequire('node:child_process').spawnSync('true');",
		'}'
	];
	await writeFile(join(root, 'fixture-bin', 'watch-commands.js'), watcher.join('\n') + '\n');
	await writeFile(join(root, 'bunfig.toml'), 'preload = ["./fixture-bin/watch-commands.js"]\n');
}

/** A plan starts no synchronous command: only the watcher's own, which proves they are seen. */
export async function checkNoSynchronousCommands(root: string) {
	const log = await readFile(join(root, 'fixture-bin', 'synchronous-commands.log'), 'utf8');
	expect([...new Set(log.trim().split('\n'))]).toEqual(['true']);
}

/** The plan saves the exact rendered primary artboard HTML and viewport metadata for the part tester. */
async function checkSavedArtboardRender(
	root: string,
	run: { imageFolder: string; generation: { artboard: string; artboardBlob: string } }
) {
	const meta = JSON.parse(
		await readFile(join(root, run.imageFolder, 'artboard-render.json'), 'utf8')
	);
	expect(meta).toMatchObject({
		html: 'artboard-0.html',
		image: 'artboard-0.png',
		sourcePath: run.generation.artboard,
		blob: run.generation.artboardBlob,
		viewport: { width: 400, height: 484 },
		elementIdScheme: 'body-document-order'
	});
	const savedHtml = await readFile(join(root, run.imageFolder, 'artboard-0.html'), 'utf8');
	expect(savedHtml).toContain('Inbox');
}
