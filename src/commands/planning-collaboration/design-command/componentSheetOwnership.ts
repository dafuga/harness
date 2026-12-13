import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import type { FactoryOwnership, FactoryOwnershipRecord } from './componentSheet.types';

const BINDING_FILES = [
	'packages/reports/specification/hub-pages-command-bindings.json',
	'packages/hub/specification/hub-pages-command-bindings.json'
];
const WIRING_ROOT = 'output/ember/singleowner';

function walkSvelte(dir: string, out: string[]): void {
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) walkSvelte(path, out);
		else if (entry.isFile() && entry.name.endsWith('.svelte')) out.push(path);
	}
}

type BindingRow = {
	component?: unknown;
	prop?: unknown;
	factory?: unknown;
	step?: unknown;
};

function bindingsOf(plan: { bindings?: unknown }): BindingRow[] {
	return Array.isArray(plan.bindings) ? (plan.bindings as BindingRow[]) : [];
}

function rowsOf(
	document: unknown
): { bindings: BindingRow[]; plan: string | null; target: string | null }[] {
	if (!document || typeof document !== 'object') return [];
	const root = document as {
		plans?: unknown;
		bindings?: unknown;
		uiWiring?: { bindings?: unknown };
	};
	if (Array.isArray(root.plans)) {
		return root.plans.map((plan) => {
			const row = plan as { plan?: unknown; target?: unknown; bindings?: unknown };
			return {
				bindings: bindingsOf(row),
				plan: typeof row.plan === 'string' ? row.plan : null,
				target: typeof row.target === 'string' ? row.target : null
			};
		});
	}
	const wiring = root.uiWiring ?? root;
	return [
		{
			bindings: bindingsOf(wiring),
			plan: null,
			target:
				typeof (wiring as { target?: unknown }).target === 'string'
					? (wiring as { target: string }).target
					: null
		}
	];
}

function recordMatches(component: unknown, suffix: string): boolean {
	return (
		typeof component === 'string' && (component === suffix || component.endsWith('/' + suffix))
	);
}

/** The path tail a recorded binding uses for a built component, across both built roots. */
function builtSuffix(relativePath: string): string | null {
	const marker = '/src/built/';
	const at = relativePath.indexOf(marker);
	return at >= 0 ? relativePath.slice(at + marker.length) : null;
}

type BindingGroup = { bindings: BindingRow[]; plan: string | null; target: string | null };

function bindingRecord(
	row: BindingRow,
	group: BindingGroup,
	source: string,
	suffix: string
): FactoryOwnershipRecord | null {
	if (!recordMatches(row.component, suffix) || typeof row.factory !== 'string') return null;
	return {
		source,
		plan: group.plan,
		target: group.target,
		component: String(row.component),
		prop: typeof row.prop === 'string' ? row.prop : null,
		factory: row.factory,
		step: typeof row.step === 'string' ? row.step : null
	};
}

function bindingFiles(root: string): string[] {
	const files: string[] = [];
	for (const candidate of BINDING_FILES) {
		const path = join(root, candidate);
		if (existsSync(path)) files.push(path);
	}
	if (!existsSync(join(root, WIRING_ROOT))) return files;
	for (const entry of readdirSync(join(root, WIRING_ROOT), { withFileTypes: true })) {
		if (!entry.isDirectory()) continue;
		for (const name of ['ui-wiring.json', 'plan.json']) {
			const path = join(root, WIRING_ROOT, entry.name, name);
			if (existsSync(path)) files.push(path);
		}
	}
	return files;
}

function recordsInFile(
	root: string,
	file: string,
	suffix: string,
	seen: Set<string>
): FactoryOwnershipRecord[] {
	let document: unknown;
	try {
		document = JSON.parse(readFileSync(file, 'utf8'));
	} catch {
		return [];
	}
	const records: FactoryOwnershipRecord[] = [];
	for (const group of rowsOf(document)) {
		for (const row of group.bindings) {
			const record = bindingRecord(row, group, relative(root, file), suffix);
			if (!record) continue;
			const key = JSON.stringify(record);
			if (!seen.has(key)) {
				seen.add(key);
				records.push(record);
			}
		}
	}
	return records;
}

function collectRecords(
	root: string,
	suffix: string,
	searched: string[]
): FactoryOwnershipRecord[] {
	const records: FactoryOwnershipRecord[] = [];
	const seen = new Set<string>();
	for (const file of bindingFiles(root)) {
		searched.push(relative(root, file));
		records.push(...recordsInFile(root, file, suffix, seen));
	}
	return records;
}

function importersOf(root: string, targetPath: string, searchedRoots: string[]): string[] {
	const importers: string[] = [];
	const target = resolve(targetPath);
	for (const builtRoot of searchedRoots) {
		const base = join(root, builtRoot);
		if (!existsSync(base)) continue;
		const files: string[] = [];
		walkSvelte(base, files);
		for (const file of files) {
			if (resolve(file) === target) continue;
			const source = readFileSync(file, 'utf8');
			for (const match of source.matchAll(/from\s+['"](\.[^'"]+\.svelte)['"]/g)) {
				if (resolve(dirname(file), match[1]) === target) {
					importers.push(relative(root, file));
					break;
				}
			}
		}
	}
	return importers.sort();
}

/**
 * Factory ownership from recorded bindings and wiring plans only, plus the built
 * files that import this component. Both built roots are searched because the
 * Hub UI is moving from packages/hub/src/built to packages/reports/src/built.
 */
export function factoryOwnershipFor(root: string, relativePath: string): FactoryOwnership {
	const suffix = builtSuffix(relativePath) ?? relativePath;
	const searched: string[] = [];
	const records = collectRecords(root, suffix, searched);
	const composedBy = importersOf(root, join(root, relativePath), [
		'packages/reports/src/built',
		'packages/hub/src/built'
	]);
	if (!records.length) {
		for (const importer of composedBy) {
			const importerSuffix = builtSuffix(importer) ?? importer;
			searched.push(`importer ${basename(importer)}`);
			records.push(...collectRecords(root, importerSuffix, []));
		}
	}
	const deduped = [...new Map(records.map((record) => [JSON.stringify(record), record])).values()];
	return { records: deduped, composedBy, searched };
}
