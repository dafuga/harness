// @harness-uid u_kw7hf3onif
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { build as viteBuild } from 'vite';
import { ExpectedCliError } from '../../../../core/errors';
import { loadBuildTool } from './loadBuildTool';
import { partTesterFolder } from './partTesterHash';

/** The global the in-page functions live under once the script has run in a page. */
export const partSightGlobal = 'partTester';

/**
 * The source of the in-page functions: beside this module, or, when this module is bundled into
 * `dist/index.js`, in the tester's folder of the checkout that bundle was built in.
 */
function controlsEntry(file: string): string {
	const here = dirname(fileURLToPath(import.meta.url));
	const found = [join(here, file), join(here, '..', partTesterFolder, file)].find(existsSync);
	if (found) return found;
	throw new ExpectedCliError(
		`The part tester's in-page functions (${partTesterFolder}/${file}) are not beside this CLI. Run Harness from its checkout.`
	);
}

/**
 * Bundle the in-page functions into one plain script that defines `partTester` in a page; the
 * interaction render's own functions, from their own file, define a global of their own.
 */
export async function partSightScript(
	file = 'partControls.ts',
	name = partSightGlobal
): Promise<string> {
	const entry = controlsEntry(file);
	// Loaded at runtime so bundling `src/cli/index.ts` does not pull Vite and its optional peers in.
	const { build } = await loadBuildTool<{ build: typeof viteBuild }>('vite');
	const built = await build({
		configFile: false,
		logLevel: 'silent',
		build: {
			write: false,
			minify: false,
			lib: { entry, formats: ['iife'], name }
		}
	});
	const [bundle] = Array.isArray(built) ? built : [built];
	if (!('output' in bundle)) throw new ExpectedCliError('The in-page tester script was not built.');
	return bundle.output[0].code;
}
