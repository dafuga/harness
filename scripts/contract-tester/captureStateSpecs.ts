import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { BrowserAction, BrowserRouteMock } from './browserRowTypes';
import type { LockedRow, LockedTaskDoc } from './shadowTypes';

export type ThemeMode = 'light' | 'dark';

export interface ContractStateEntry {
	id: string;
	props: Record<string, unknown>;
	snippets?: Record<string, string>;
	callbacks?: string[];
	returns?: Record<string, unknown>;
	bindings?: string[];
	path?: string;
	routes?: BrowserRouteMock[];
	actions?: BrowserAction[];
	themes?: ThemeMode[];
}

interface UnitContractInput {
	name?: string;
	type?: string;
	required?: boolean;
	default?: unknown;
	description?: string;
	examples?: unknown[];
}

export interface UnitDoc {
	id?: string;
	owns?: { source?: string[] };
	runtime?: { entry?: string };
	contract?: { inputs?: UnitContractInput[]; themes?: ThemeMode[] };
}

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
		sources.find((f) => f.endsWith('.svelte') && !f.endsWith('/components/Select.svelte')) ??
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
		const prop = rawName.includes('.') ? rawName.split('.').pop()! : rawName;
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
		if (Array.isArray(input.examples) && input.examples.length > 0) {
			props[prop] = input.examples[0];
		} else if (input.default !== undefined && input.default !== 'undefined (omitted)') {
			props[prop] = input.default;
		} else if (input.required) {
			props[prop] = type === 'number' ? 0 : type === 'boolean' ? false : 'Sample';
		}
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
): Record<string, unknown> {
	const props = { ...baseProps };
	const normalized = stateId.toLowerCase();
	for (const flag of booleanProps) {
		if (normalized === flag.toLowerCase() || normalized.includes(flag.toLowerCase())) {
			props[flag] = true;
		}
	}
	return props;
}

export function extractStatesFromSpec(
	spec: Record<string, unknown>,
	unit: UnitDoc
): ContractStateEntry[] {
	const {
		props: baseProps,
		snippets: baseSnippets,
		booleanProps
	} = synthesizeDefaultFixtures(unit);
	const byId = new Map<string, ContractStateEntry>();
	for (const item of Array.isArray(spec.states) ? spec.states : []) {
		if (typeof item === 'string' && item.trim()) {
			const id = item.trim();
			byId.set(id, {
				id,
				props: applyStateHeuristic(id, baseProps, booleanProps),
				snippets: baseSnippets
			});
		} else if (typeof item === 'object' && item !== null) {
			const rec = item as Partial<ContractStateEntry> & { id?: string; name?: string };
			const id = String(rec.id ?? rec.name ?? '').trim();
			if (!id) continue;
			byId.set(id, {
				...rec,
				id,
				props: { ...applyStateHeuristic(id, baseProps, booleanProps), ...(rec.props ?? {}) },
				snippets: { ...baseSnippets, ...(rec.snippets ?? {}) }
			});
		}
	}
	const rows = Array.isArray(spec.exampleTests) ? (spec.exampleTests as LockedRow[]) : [];
	for (const row of rows) {
		const id = (row.state ?? (row.kind === 'state' ? row.caseId : undefined))?.trim();
		if (!id || byId.has(id)) continue;
		byId.set(id, {
			id,
			props: {
				...applyStateHeuristic(id, baseProps, booleanProps),
				...(row.browser?.props ?? row.ssr?.props ?? {})
			},
			snippets: { ...baseSnippets, ...(row.browser?.snippets ?? row.ssr?.snippets ?? {}) },
			callbacks: row.browser?.callbacks,
			returns: row.browser?.returns,
			bindings: row.browser?.bindings,
			path: row.browser?.path,
			routes: row.browser?.routes,
			actions: row.browser?.actions
		});
	}
	if (byId.size === 0) {
		byId.set('default', { id: 'default', props: { ...baseProps }, snippets: baseSnippets });
		for (const flag of booleanProps) {
			byId.set(flag, { id: flag, props: { ...baseProps, [flag]: true }, snippets: baseSnippets });
		}
	}
	return [...byId.values()];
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
