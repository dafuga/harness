import { join } from 'node:path';
import type * as NodeUrl from 'node:url';
import { expect, test, vi } from 'vitest';
import {
	partSightGlobal,
	partSightScript
} from '../../../src/commands/development-tooling/build-command/part-tester/partSightScript';

const bundle = vi.hoisted(() => ({ file: '' }));

// Bundling moves every module into `dist/index.js`, so "beside this module" becomes `dist/`.
vi.mock('node:url', async (original) => ({
	...(await original<typeof NodeUrl>()),
	fileURLToPath: (url: string | URL) => bundle.file || String(url)
}));

// The built CLI reads the app's theme with the same in-page functions as a run from source. Their
// source is not in `dist/`: it is in the checkout the bundle was built in, one folder up.
test('the bundled CLI finds the in-page tester functions in its own checkout', async () => {
	bundle.file = join(process.cwd(), 'dist/index.js');
	const script = await partSightScript();
	expect(script).toContain(partSightGlobal);
	expect(script).toContain('themeTokens');
});

test('a bundle with no checkout around it says so in one plain line', async () => {
	bundle.file = '/nowhere/dist/index.js';
	const failure = await partSightScript().then(
		() => undefined,
		(error: Error) => error
	);
	expect(failure?.name).toBe('ExpectedCliError');
	expect(failure?.message).toMatch(/partControls\.ts/);
	expect(failure?.message.split('\n')).toHaveLength(1);
});
