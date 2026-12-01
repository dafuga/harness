import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type {
	ContractStateEntry,
	SkippedStateEntry,
	ThemeMode,
	UnitDoc
} from './captureStateTypes';
import type { LockedRow, LockedTaskDoc } from './shadowTypes';

export type { ContractStateEntry, SkippedStateEntry, ThemeMode, UnitDoc };

export function loadUnitDoc(repoRoot: string, unitId: string): UnitDoc | null {
	const unitPath = join(repoRoot, 'specification/units', `${unitId}.json`);
	if (!existsSync(unitPath)) return null;
	return JSON.parse(readFileSync(unitPath, 'utf8')) as UnitDoc;
}

export function resolveComponentTarget(
	unit: UnitDoc
): { pkgDir: string; componentFile: string } | null {
	const sources = unit.owns?.source ?? [];
	const entry = unit.runtime?.entry;
	const file =
		(entry && entry.endsWith('.svelte') ? entry : undefined) ??
		sources.find((f) => f.endsWith('.svelte'));
	if (!file) return null;
	const match = /^(packages\/[^/]+)\//.exec(file);
	return match ? { pkgDir: match[1], componentFile: file } : null;
}

function synthesizeDefaultFixtures(unit: UnitDoc): {
	props: Record<string, unknown>;
	snippets: Record<string, string>;
	booleanProps: Set<string>;
} {
	const props: Record<string, unknown> = {};
	const snippets: Record<string, string> = {};
	const booleanProps = new Set<string>();
	for (const input of unit.contract?.inputs ?? []) {
		const rawName = String(input.name ?? '');
		const prop = rawName.split('.').pop();
		if (!prop) continue;
		const type = String(input.type ?? '').toLowerCase();
		if (type.includes('snippet')) {
			const desc = String(input.description ?? '').toLowerCase();
			snippets[prop] = desc.includes('option')
				? '<option value="">None</option><option value="open">Open</option><option value="closed">Closed</option>'
				: '<span>Sample content</span>';
			continue;
		}
		if (type === 'boolean') booleanProps.add(prop);
		if (Array.isArray(input.examples) && input.examples.length > 0) props[prop] = input.examples[0];
		else if (input.default !== undefined && input.default !== 'undefined (omitted)')
			props[prop] = input.default;
		else if (input.required)
			props[prop] = type === 'number' ? 0 : type === 'boolean' ? false : 'Sample';
	}
	return { props, snippets, booleanProps };
}

export function detectModuleThemes(
	repoRoot: string,
	pkgDir: string,
	componentFile: string,
	explicit?: ThemeMode[]
): ThemeMode[] {
	if (explicit && explicit.length > 0) return [...new Set(explicit)];
	const candidates = [
		resolve(repoRoot, componentFile),
		resolve(repoRoot, pkgDir, 'src/app.css'),
		resolve(repoRoot, pkgDir, 'src/lib/styles/tokens.css'),
		resolve(repoRoot, pkgDir, 'src/lib/styles/app-tokens.css'),
		resolve(repoRoot, pkgDir, 'src/lib/styles/app-theme-light.css'),
		resolve(repoRoot, pkgDir, 'src/lib/styles/base.css')
	];
	for (const file of candidates) {
		if (!existsSync(file)) continue;
		const text = readFileSync(file, 'utf8');
		if (
			/prefers-color-scheme|data-theme|\.dark\b|--[a-z]+-(?:bg|fg|surface|text|border)/i.test(text)
		) {
			return ['light', 'dark'];
		}
	}
	return ['light'];
}

function applyStateHeuristic(
	stateId: string,
	baseProps: Record<string, unknown>,
	booleanProps: Set<string>
): { matched: boolean; props: Record<string, unknown> } {
	const props = { ...baseProps };
	const normalized = stateId.toLowerCase();
	if (normalized === 'default') return { matched: true, props };
	let matched = false;
	for (const flag of booleanProps) {
		if (normalized === flag.toLowerCase() || normalized.includes(flag.toLowerCase())) {
			props[flag] = true;
			matched = true;
		}
	}
	return { matched, props };
}

function hasExplicitFixture(rec: Partial<ContractStateEntry>): boolean {
	return (
		Object.keys(rec.props ?? {}).length > 0 ||
		Object.keys(rec.snippets ?? {}).length > 0 ||
		(rec.actions?.length ?? 0) > 0 ||
		(rec.routes?.length ?? 0) > 0 ||
		Boolean(rec.path)
	);
}

function resolveStateEntry(
	id: string,
	rec: Partial<ContractStateEntry>,
	base: {
		props: Record<string, unknown>;
		snippets: Record<string, string>;
		booleanProps: Set<string>;
	}
): ContractStateEntry | null {
	const h = applyStateHeuristic(id, base.props, base.booleanProps);
	if (!h.matched && !hasExplicitFixture(rec)) return null;
	return {
		...rec,
		id,
		props: { ...h.props, ...(rec.props ?? {}) },
		snippets: { ...base.snippets, ...(rec.snippets ?? {}) }
	};
}

export function extractStatesFromSpec(
	spec: Record<string, unknown>,
	unit: UnitDoc
): { states: ContractStateEntry[]; skipped: SkippedStateEntry[] } {
	const base = synthesizeDefaultFixtures(unit);
	const byId = new Map<string, ContractStateEntry>();
	const skipped: SkippedStateEntry[] = [];
	const seenSkipped = new Set<string>();
	const register = (id: string, rec: Partial<ContractStateEntry>, reason: string) => {
		if (!id || byId.has(id) || seenSkipped.has(id)) return;
		const entry = resolveStateEntry(id, rec, base);
		if (entry) byId.set(id, entry);
		else {
			seenSkipped.add(id);
			skipped.push({ state: id, reason });
		}
	};
	for (const item of Array.isArray(spec.states) ? spec.states : []) {
		if (typeof item === 'string') {
			register(
				item.trim(),
				{},
				'Unknown state name: no matching contract prop or explicit fixture.'
			);
		} else if (typeof item === 'object' && item !== null) {
			const rec = item as Partial<ContractStateEntry> & { id?: string; name?: string };
			register(
				String(rec.id ?? rec.name ?? '').trim(),
				rec,
				'Unknown state name: no matching contract prop or explicit fixture.'
			);
		}
	}
	for (const row of Array.isArray(spec.exampleTests) ? (spec.exampleTests as LockedRow[]) : []) {
		const id = (row.state ?? (row.kind === 'state' ? row.caseId : undefined))?.trim() ?? '';
		register(
			id,
			{
				props: row.browser?.props ?? row.ssr?.props,
				snippets: row.browser?.snippets ?? row.ssr?.snippets,
				callbacks: row.browser?.callbacks,
				returns: row.browser?.returns,
				bindings: row.browser?.bindings,
				path: row.browser?.path,
				routes: row.browser?.routes,
				actions: row.browser?.actions
			},
			'Unknown state name: no matching contract prop or structured row fixture.'
		);
	}
	if (byId.size === 0 && skipped.length === 0) {
		byId.set('default', { id: 'default', props: { ...base.props }, snippets: base.snippets });
		for (const flag of base.booleanProps) {
			byId.set(flag, { id: flag, props: { ...base.props, [flag]: true }, snippets: base.snippets });
		}
	}
	return { states: [...byId.values()], skipped };
}

export function loadContractTargets(
	repoRoot: string,
	inputPath: string,
	unitIds?: Set<string>
): Array<{ unitId: string; spec: Record<string, unknown> }> {
	const abs = resolve(repoRoot, inputPath);
	const files = statSync(abs).isDirectory()
		? readdirSync(abs)
				.filter((f) => f.endsWith('.json'))
				.sort()
				.map((f) => join(abs, f))
		: [abs];
	const targets: Array<{ unitId: string; spec: Record<string, unknown> }> = [];
	for (const file of files) {
		const parsed = JSON.parse(readFileSync(file, 'utf8')) as Partial<LockedTaskDoc> & {
			id?: string;
		};
		const unitId = String(parsed.module ?? parsed.id ?? '');
		if (!unitId || (unitIds && !unitIds.has(unitId))) continue;
		let spec: Record<string, unknown> = parsed as Record<string, unknown>;
		if (typeof parsed.instructions === 'string') {
			const idx = parsed.instructions.indexOf('{');
			if (idx !== -1) spec = JSON.parse(parsed.instructions.slice(idx));
		}
		targets.push({ unitId, spec });
	}
	return targets;
}
