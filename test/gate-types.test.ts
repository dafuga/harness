import { execFile } from 'node:child_process';
import { expect, it } from 'vitest';

// Waits without blocking: a blocked test worker stops answering and the run reports an error.
const bun = (args: string[]) =>
	new Promise<{ failed: boolean; out: string }>((done) =>
		execFile('bun', args, { maxBuffer: 1 << 24 }, (error, out) => done({ failed: !!error, out }))
	);

it('type checks', async () => {
	const tsc = ['x', 'tsc', '--noEmit', '-p', 'tsconfig.json'];
	expect((await bun(tsc)).failed).toBe(false);
}, 600_000);

// The root settings leave scripts/ out; a missing name there only shows when a run gets that far.
it('type checks the batch check', async () => {
	const settings = '--noEmit --strict --skipLibCheck --allowImportingTsExtensions --types node,bun';
	const module = '--target esnext --module esnext --moduleResolution bundler';
	const folder = 'scripts/shared-checks/TestFactory/';
	const files = ['checkBatch.ts', 'checkBatchReporter.ts'].map((name) => folder + name);
	const args = ['x', 'tsc', ...settings.split(' '), ...module.split(' '), ...files];
	const { out } = await bun(args);
	// Imports lead into packages with their own settings; only these files are judged here.
	expect(out.split('\n').filter((line) => line.startsWith(folder + 'checkBatch'))).toEqual([]);
}, 600_000);
