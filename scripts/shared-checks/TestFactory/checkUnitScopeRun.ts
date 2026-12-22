/** `harness test units --scope`: select, run the units, then the type checks of the scope. */
import { checkTypes } from '../../../src/commands/development-tooling/factory-command/LandFactory/landFactoryTypes';
import { checkGit } from '../checkGit';
import { branchState } from '../checkUnitHistory';
import { runSelection } from '../checkUnitRun';
import type { SweepOptions } from './checkUnitSweep';
import { unitScope, type Scope } from './checkUnitScope';

type Options = SweepOptions & { scope?: string };

/** The files a scope looks at, and the commit they are compared with. */
function scopeFiles(root: string, options: Options) {
	const base = options.against ?? options.base ?? branchState(root).last;
	if (options.changed) return { files: options.changed, base };
	if (!base) return { files: undefined, base };
	const diff = checkGit(root, ['diff', '--no-renames', '--name-only', '-z', base + '...HEAD']);
	return { files: diff.split('\0').filter(Boolean), base };
}

export async function runScoped(root: string, options: Options, parts: string[]) {
	const { scope, changed: _, base: __, ...rest } = options;
	if (!scope) {
		if (parts.length) throw Error('Part names need --scope part');
		return runSelection(root, options);
	}
	if (scope !== 'part' && scope !== 'changed' && scope !== 'page')
		throw Error('Expected --scope part, changed or page');
	if (options.only) throw Error('Name parts instead of --only with --scope');
	const { files, base } = scopeFiles(root, options);
	// With nothing to compare with, what changed is unknown: then everything runs.
	const used: Scope = scope === 'changed' && !files ? 'page' : scope;
	const picked = unitScope(root, used, files ?? [], parts);
	const named = options.units && new Set(options.units);
	const units = picked.units.filter((id) => !named || named.has(id));
	const ids = options.design ? [] : picked.types;
	const ran = units.length
		? await runSelection(root, { ...rest, units })
		: { completed: true, total: 0, rows: [] };
	const types = ids.length ? await checkTypes(root, ids, base ?? 'HEAD') : { rows: [] };
	const failed = types.rows.filter((row) => 'error' in row && row.error);
	const narrowed = picked.units.length - units.length;
	const report = {
		asked: scope as Scope,
		used,
		parts: picked.parts,
		units: units.length,
		types: ids,
		leftOut: narrowed
			? [...picked.leftOut, { what: 'units', why: 'not in --units-file', count: narrowed }]
			: picked.leftOut
	};
	return {
		...ran,
		completed: ran.completed && !failed.length,
		scope: report,
		typeRows: types.rows
	};
}
