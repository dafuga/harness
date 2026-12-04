import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
	createBrowserRowHost,
	type BrowserRowHostOptions
} from '../../scripts/contract-tester/browserRowHost';
import type { FixtureSet } from './contractBrowserFixtures.types';
import { createTempDirectorySync } from './temporary';

export type { FixtureSet } from './contractBrowserFixtures.types';

export const repoRoot = fileURLToPath(new URL('../../', import.meta.url));

/**
 * Writes Svelte fixture modules under packages/reports/node_modules/.cache (ignored by git) so the
 * reports package's Vite server compiles them with the same Svelte copy as real components.
 */
export function writeFixtures(files: Record<string, string>): FixtureSet {
	const base = join(repoRoot, 'packages/reports/node_modules/.cache');
	mkdirSync(base, { recursive: true });
	const dir = createTempDirectorySync('contract-browser-fixtures-', base);
	for (const [name, source] of Object.entries(files)) writeFileSync(join(dir, name), source);
	return {
		file: (name) => relative(repoRoot, join(dir, name)),
		cleanup: () => rmSync(dir, { recursive: true, force: true })
	};
}

/** A browser host whose unit ownership comes from the given map (unit id -> owned files). */
export function fixtureHost(
	owned: Record<string, string[]>,
	options: BrowserRowHostOptions = {},
	timeoutMs = 1_500
) {
	return createBrowserRowHost(repoRoot, undefined, timeoutMs, {
		settleMs: 300,
		ownedSources: (unitId) => owned[unitId]?.map((file) => resolve(repoRoot, file)),
		...options
	});
}
