// @harness-uid u_kw7hf3onif
import { ExpectedCliError } from '../../../core/errors';
import type { CheckInput } from './checkDesignPlan.types';
import type { PlannedModuleInput, RepoModuleCatalog } from './moduleCatalog.types';

const validStatuses = new Set(['exists', 'new', 'changes', 'reuse-planned']);
const codeModuleWord =
	/\b(store|api|client|service|helper|formatter|format|grouper|grouping|filter|sort|state|action|controller|hook|query|cache|sync|validator|resolver|handler|router|navigation|loader|feed|manager|tracker|adapter|repository|module|endpoint|mutation|live|update|undo|editor|persistence|open|close|dismiss|dialog|source|view|reader|read|writer|fetcher|projection|catalog|session|conflict|reorder|schema|count|toggle|selector|switcher|workflow|dispatch|polling|stream|builder|countdown|timer|approval|auth|gate|gateway|guard|checker|parser|mapper|normalizer|serializer|provider|scheduler|monitor|verifier|importer|exporter)s?\b/i;

/** Maximum coherent non-visual code modules per page (prevents raw field-by-field dumps). */
const maxCodeModules = 12;

function existingPathFault(name: string, status: string, path: string, allPaths?: Set<string>) {
	if (path === 'NEW')
		return `Non-visual module "${name}" has status ${status} and requires a real repo path instead of NEW.`;
	if (allPaths && !allPaths.has(path))
		return `Non-visual module "${name}" references unknown repo path "${path}". Use an exact path from Existing repo modules or NEW.`;
	return undefined;
}

function pathFault(name: string, status: string, path: string, allPaths?: Set<string>) {
	if (!path)
		return `Non-visual module "${name}" is missing repoPath (use an existing path or NEW).`;
	if (status === 'reuse-planned') {
		return path.startsWith('PLANNED:')
			? undefined
			: `Non-visual module "${name}" has status reuse-planned so repoPath must start with PLANNED: (got "${path}").`;
	}
	if (status === 'new') {
		return path === 'NEW'
			? undefined
			: `Non-visual module "${name}" has status new so repoPath must be NEW (got "${path}").`;
	}
	return existingPathFault(name, status, path, allPaths);
}

function rowFault(
	row: { name: string; repoPath?: string; status?: string },
	allPaths?: Set<string>
): string | undefined {
	if (!row.status || !validStatuses.has(row.status))
		return `Non-visual module "${row.name}" must have status exists, changes, or new (got "${row.status ?? 'missing'}").`;
	return pathFault(row.name, row.status, row.repoPath?.trim() ?? '', allPaths);
}

function splitIdentifierWords(name: string): string {
	return name
		.replace(/([a-z0-9])([A-Z])/g, '$1 $2')
		.replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
		.replace(/[_-]+/g, ' ');
}

function fieldDumpFault(rows: { name: string }[]): string | undefined {
	if (rows.length > maxCodeModules)
		return `Too many non-visual modules (${rows.length}): group individual data fields into at most ${maxCodeModules} real code modules (stores, APIs, helpers, actions, state controllers).`;
	const codeLike = rows.filter((r) => codeModuleWord.test(splitIdentifierWords(r.name))).length;
	if (rows.length >= 2 && codeLike / rows.length < 0.6)
		return 'Non-visual modules look like individual UI data fields instead of real code modules (stores, API clients, helpers, state, actions, controllers).';
	return undefined;
}

/** Rejects Step 1 module lists that look like raw UI data fields instead of real code modules. */
export function validateDataFieldDump(rows: { name: string }[]) {
	const dump = fieldDumpFault(rows);
	if (dump) throw new ExpectedCliError(dump);
}

/** Validates per-row repoPath and status against the discovered repo catalog (safe for split match batches). */
export function validateStep1ModuleRows(items: PlannedModuleInput[], catalog: RepoModuleCatalog) {
	if (!catalog.allPaths.size) return;
	if (!items.length)
		throw new ExpectedCliError('List at least one real non-visual code module for this page.');
	for (const row of items) {
		const fault = rowFault(row, catalog.allPaths);
		if (fault) throw new ExpectedCliError(fault);
	}
}

/** Validates Step 1 non-visual code modules against the discovered repo catalog. */
export function validateStep1Modules(items: PlannedModuleInput[], catalog: RepoModuleCatalog) {
	if (!catalog.allPaths.size) return;
	validateStep1ModuleRows(items, catalog);
	validateDataFieldDump(items);
}

/** Scripted check rejecting Implied-by-design data-field lists or invalid repo paths when repo modules exist. */
export function modulePlanFault(plan: CheckInput): string | undefined {
	const rows = plan.data as { name: string; repoPath?: string; status?: string }[];
	const enforce = Boolean(plan.hasRepoModules) || rows.some((r) => Boolean(r.repoPath));
	if (!enforce) return undefined;
	if (!rows.length) return 'Plan is missing non-visual modules.';
	for (const row of rows) {
		const fault = rowFault(row);
		if (fault) return fault;
	}
	return fieldDumpFault(rows);
}
