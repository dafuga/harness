// @harness-uid u_kw7hf3onif
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { ExpectedCliError } from '../../../../core/errors';

/** The global the in-page functions live under once the script has run in a page. */
export const partSightGlobal = 'partTester';

/** Bundle the in-page functions into one plain script that defines `partTester` in a page. */
export async function partSightScript(): Promise<string> {
	const entry = join(dirname(fileURLToPath(import.meta.url)), 'partControls.ts');
	const built = await build({
		configFile: false,
		logLevel: 'silent',
		build: {
			write: false,
			minify: false,
			lib: { entry, formats: ['iife'], name: partSightGlobal }
		}
	});
	const [bundle] = Array.isArray(built) ? built : [built];
	if (!('output' in bundle)) throw new ExpectedCliError('The in-page tester script was not built.');
	return bundle.output[0].code;
}
