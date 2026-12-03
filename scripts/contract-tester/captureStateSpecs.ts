// @harness-uid u_34c4xlhr4a
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type {
	ContractStateEntry,
	SkippedStateEntry,
	ThemeMode,
	UnitDoc
} from './captureStateTypes';
import { registerRowStates, registerSpecStates } from './captureStateRegistration';
import type { ContractInput, RegisterState } from './captureStateSpecs.types';
import type { LockedTaskDoc } from './shadowTypes';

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

/** The sample value for a prop, or null when the contract gives none and the prop is optional. */
function sampleProp(input: ContractInput, type: string): { value: unknown } | null {
	if (Array.isArray(input.examples) && input.examples.length > 0)
		return { value: input.examples[0] };
	if (input.default !== undefined && input.default !== 'undefined (omitted)')
		return { value: input.default };
	if (!input.required) return null;
	return { value: type === 'number' ? 0 : type === 'boolean' ? false : 'Sample' };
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
			if (input.required) snippets[prop] = '<span>Sample content</span>';
			continue;
		}
		if (type === 'boolean') booleanProps.add(prop);
		const sample = sampleProp(input, type);
		if (sample) props[prop] = sample.value;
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

/** A state name matches only "default" or the exact name of a boolean contract prop. */
function applyStateName(
	stateId: string,
	baseProps: Record<string, unknown>,
	booleanProps: Set<string>
): { matched: boolean; props: Record<string, unknown> } {
	if (stateId === 'default') return { matched: true, props: { ...baseProps } };
	if (!booleanProps.has(stateId)) return { matched: false, props: { ...baseProps } };
	return { matched: true, props: { ...baseProps, [stateId]: true } };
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
	const h = applyStateName(id, base.props, base.booleanProps);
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
	const register: RegisterState = (id, rec, reason) => {
		if (!id || byId.has(id) || seenSkipped.has(id)) return;
		const entry = resolveStateEntry(id, rec, base);
		if (entry) byId.set(id, entry);
		else {
			seenSkipped.add(id);
			skipped.push({ state: id, reason });
		}
	};
	registerSpecStates(spec, register);
	registerRowStates(spec, register);
	if (byId.size === 0 && skipped.length === 0) {
		skipped.push({ state: '*', reason: 'Contract lists no states; nothing is invented.' });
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
