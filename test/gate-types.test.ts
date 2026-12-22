import { execFileSync, spawnSync } from 'node:child_process';
import { expect, it } from 'vitest';

it('type checks', () => {
	const tsc = ['x', 'tsc', '--noEmit', '-p', 'tsconfig.json'];
	expect(() => execFileSync('bun', tsc, { stdio: 'pipe' })).not.toThrow();
}, 600_000);

// The root settings leave scripts/ out; a missing name there only shows when a run gets that far.
it('type checks the batch check', () => {
	const settings = '--noEmit --strict --skipLibCheck --allowImportingTsExtensions --types node,bun';
	const module = '--target esnext --module esnext --moduleResolution bundler';
	const folder = 'scripts/shared-checks/TestFactory/';
	const files = ['checkBatch.ts', 'checkBatchReporter.ts'].map((name) => folder + name);
	const args = ['x', 'tsc', ...settings.split(' '), ...module.split(' '), ...files];
	const out = spawnSync('bun', args, { encoding: 'utf8' }).stdout;
	// Imports lead into packages with their own settings; only these files are judged here.
	expect(out.split('\n').filter((line) => line.startsWith(folder + 'checkBatch'))).toEqual([]);
}, 600_000);
