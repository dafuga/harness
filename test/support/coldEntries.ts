import { execFile } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { expect } from 'vitest';

const run = promisify(execFile);

type ColdRun = {
	runtime: 'bun' | 'node';
	target: string;
	directory: string;
	item: { entry: string; code: string };
	expected: unknown;
};

async function runCold({ runtime, target, directory, item, expected }: ColdRun): Promise<void> {
	const code = `const workspace = ${JSON.stringify(directory)}; const m = await import(${JSON.stringify(pathToFileURL(target).href)}); ${item.code}`;
	const args = runtime === 'node' ? ['--input-type=module', '-e', code] : ['-e', code];
	const { stdout } = await run(runtime, args, { encoding: 'utf8', timeout: 10000 });
	expect(JSON.parse(stdout), `${runtime}: ${item.entry}`).toEqual(expected);
}

async function checkEntry(
	item: { entry: string; code: string },
	index: number,
	directory: string,
	expected: unknown
): Promise<void> {
	const entry = resolve(import.meta.dirname, '../..', item.entry);
	const bundle = join(directory, `entry-${index}.mjs`);
	const nodeCheck = run(
		'bun',
		['build', entry, '--target=node', '--format=esm', `--outfile=${bundle}`],
		{ timeout: 20000 }
	).then(() => runCold({ runtime: 'node', target: bundle, directory, item, expected }));
	await Promise.all([
		runCold({ runtime: 'bun', target: entry, directory, item, expected }),
		nodeCheck
	]);
}

/** Fresh Bun source imports and fresh Node bundle imports must expose the same supported call. */
export async function assertColdEntries(
	cases: Array<{ entry: string; code: string }>,
	expected: unknown
): Promise<void> {
	const directory = mkdtempSync(join(tmpdir(), 'harness-cold-entry-'));
	try {
		await Promise.all(cases.map((item, index) => checkEntry(item, index, directory, expected)));
	} finally {
		rmSync(directory, { recursive: true, force: true });
	}
}
