import { existsSync, statSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import type { CallJob, CallOutcome, InvokeSpec } from './callRowSchema.types';
import { resolveModuleFiles, standInFault } from './standInFiles';
import { parseModules } from './standInSchema';

/** A Svelte module (`*.svelte.ts`): only a package's Vite server can compile its runes. */
export function isSvelteModule(file: string): boolean {
	return /\.svelte\.[jt]s$/.test(file);
}

/**
 * Checks `invoke.pkgDir` and `invoke.modules` before anything is loaded. Returns undefined for a
 * row that gives neither: such a row is loaded by plain imports.
 */
export function planVite(
	unit: { root: string; id: string; owned: string[] },
	spec: InvokeSpec
): CallJob['vite'] | CallOutcome | undefined {
	const replaces = spec.modules !== undefined && spec.modules !== null;
	if (spec.pkgDir === undefined) {
		if (!replaces) return undefined;
		const reason =
			'Cannot use invoke.modules: it needs invoke.pkgDir, the package that loads them.';
		return { verdict: 'not-expressible', reason };
	}
	const root = resolve(unit.root);
	const pkg = resolve(root, spec.pkgDir);
	if (!pkg.startsWith(root + sep) || !existsSync(pkg) || !statSync(pkg).isDirectory()) {
		const reason = `invoke.pkgDir ${spec.pkgDir} is not a package folder inside the repository.`;
		return { verdict: 'contract-defect', reason };
	}
	const owner = {
		root,
		unitId: unit.id,
		owned: unit.owned.map((file) => resolve(root, file)),
		component: resolve(root, spec.file)
	};
	try {
		const parsed = parseModules(spec.modules, 'invoke.modules');
		return {
			pkgDir: spec.pkgDir,
			modules: resolveModuleFiles(owner, parsed, 'invoke.modules')
		};
	} catch (err) {
		return standInFault(err) as CallOutcome;
	}
}
