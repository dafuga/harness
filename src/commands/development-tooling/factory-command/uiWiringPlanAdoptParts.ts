import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { BUILT_COMPONENTS_ROOT } from './uiWiringCompositionSpecs';

export interface AdoptedPartSummary {
	name: string;
	componentPath: string;
	acceptedBuild: string;
	acceptedCommit: string;
	addedProps: string[];
	alreadyPresent: boolean;
}

export interface AdoptAcceptedPartsOptions {
	root: string;
	planPath: string;
	parts: readonly string[];
	outPath?: string;
	acceptedListPath?: string;
	pinsDir?: string;
}

export interface AdoptAcceptedPartsResult {
	planName: string;
	planPath: string;
	outPath?: string;
	beforeSha256: string;
	afterSha256: string;
	adopted: AdoptedPartSummary[];
	preservedStates: number;
	preservedInventory: number;
	diffText: string;
	updatedPlan: Record<string, unknown>;
}

interface AcceptedEntry {
	name: string;
	build: string;
	commit: string;
}

type BindingRecord = Record<string, unknown> & {
	component?: string;
	kind?: string;
	prop?: string;
	factory?: string;
	step?: string;
};

function sha256Of(text: string): string {
	return createHash('sha256').update(text, 'utf8').digest('hex');
}

function readAcceptedMap(listPath: string): Map<string, AcceptedEntry> {
	if (!existsSync(listPath)) {
		throw new Error(`Accepted list not found at ${listPath}`);
	}
	const out = new Map<string, AcceptedEntry>();
	for (const raw of readFileSync(listPath, 'utf8').split(/\r?\n/)) {
		const parts = raw.trim().split(/\s+/);
		if (parts.length >= 2 && parts[0]) {
			out.set(parts[0], { name: parts[0], build: parts[1], commit: parts[2] ?? 'unknown' });
		}
	}
	return out;
}

function loadAcceptedPartBindings(pinsDir: string, partName: string): {
	componentPath: string;
	bindings: BindingRecord[];
} {
	const pinPath = join(pinsDir, `${partName}.input.json`);
	if (!existsSync(pinPath)) {
		throw new Error(`Pinned plan for accepted part "${partName}" not found at ${pinPath}`);
	}
	const pin = JSON.parse(readFileSync(pinPath, 'utf8')) as {
		approvedPlan?: { uiWiring?: { bindings?: BindingRecord[] } };
		uiWiring?: { bindings?: BindingRecord[] };
	};
	const allBindings = pin.approvedPlan?.uiWiring?.bindings ?? pin.uiWiring?.bindings ?? [];
	const componentPath = `${BUILT_COMPONENTS_ROOT}${partName}.svelte`;
	const own = allBindings.filter((b) => b.component === componentPath && b.kind !== 'route');
	if (!own.length) {
		throw new Error(`Pinned plan for "${partName}" has no non-route bindings for ${componentPath}`);
	}
	return { componentPath, bindings: own.map((b) => ({ ...b })) };
}

function buildSharedSummary(partName: string, bindings: readonly BindingRecord[], states: readonly unknown[]): string {
	const propLines = bindings.map((b) => `${String(b.prop ?? '')} -> ${String(b.factory ?? 'ui-local')}.${String(b.step ?? '')}`);
	const stateNames = states
		.map((s) => (s && typeof s === 'object' ? String((s as { name?: unknown }).name ?? '') : ''))
		.filter(Boolean);
	return [partName, ...propLines, ...(stateNames.length ? [`States: ${stateNames.join(', ')}`] : [])].join('\n');
}

function formatDiff(res: Omit<AdoptAcceptedPartsResult, 'diffText' | 'updatedPlan'>): string {
	const lines = [
		`Plan: ${res.planName}`,
		`Source: ${res.planPath}`,
		...(res.outPath ? [`Output: ${res.outPath}`] : []),
		`planSha256: ${res.beforeSha256.slice(0, 12)} -> ${res.afterSha256.slice(0, 12)}`,
		`Preserved unchanged: ${res.preservedStates} states, ${res.preservedInventory} inventory controls`,
		'Adopted locked parts:'
	];
	for (const p of res.adopted) {
		const status = p.alreadyPresent && !p.addedProps.length ? 'already present' : `+${p.addedProps.length} bindings (${p.addedProps.join(', ')})`;
		lines.push(`  + ${p.name} [${p.acceptedBuild} @ ${p.acceptedCommit}] (${p.componentPath}): ${status}`);
	}
	return lines.join('\n');
}

/**
 * Deterministically add accepted shared building blocks (with their exact pinned bindings)
 * into an approved UI plan.json without hand-editing or re-running a planning model.
 */
export function adoptAcceptedPartsInPlan(options: AdoptAcceptedPartsOptions): AdoptAcceptedPartsResult {
	const raw = JSON.parse(readFileSync(options.planPath, 'utf8')) as Record<string, unknown>;
	const basePlan = (raw.approvedPlan && typeof raw.approvedPlan === 'object' ? raw.approvedPlan : raw) as Record<string, unknown>;
	const beforeSha256 = sha256Of(JSON.stringify(basePlan, null, 2) + '\n');
	const updated = JSON.parse(JSON.stringify(basePlan)) as Record<string, unknown>;
	const wiring = updated.uiWiring as Record<string, unknown> | undefined;
	if (!wiring || !Array.isArray(wiring.bindings)) {
		throw new Error(`Plan at ${options.planPath} has no uiWiring.bindings array`);
	}
	const acceptedPath = options.acceptedListPath ?? join(options.root, 'output/ember/opus/accepted/v13.txt');
	const pinsDir = options.pinsDir ?? join(options.root, 'output/ember/opus/pins');
	const accepted = readAcceptedMap(acceptedPath);
	const bindings = wiring.bindings as BindingRecord[];
	const states = Array.isArray(wiring.states) ? wiring.states : [];
	const inventory = Array.isArray(wiring.inventory) ? wiring.inventory : [];
	const partsList = Array.isArray(updated.parts) ? (updated.parts as string[]) : [];
	const sections = Array.isArray(updated.sections) ? (updated.sections as Array<Record<string, unknown>>) : [];
	const shared = Array.isArray(updated.shared) ? (updated.shared as Array<Record<string, unknown>>) : [];
	const components = Array.isArray(wiring.components) ? (wiring.components as Array<Record<string, unknown>>) : undefined;
	const existingKeys = new Set(bindings.map((b) => `${String(b.component ?? '')}|${String(b.kind ?? '')}|${String(b.prop ?? '')}`));
	const adopted: AdoptedPartSummary[] = [];

	for (const rawName of options.parts) {
		const name = rawName.trim();
		if (!name) continue;
		const acc = accepted.get(name);
		if (!acc) {
			throw new Error(`Part "${name}" is not listed in accepted list ${acceptedPath}`);
		}
		const { componentPath, bindings: partBindings } = loadAcceptedPartBindings(pinsDir, name);
		const alreadyPresent = partsList.includes(name);
		if (!alreadyPresent) partsList.push(name);
		const firstSection = sections[0];
		if (firstSection && Array.isArray(firstSection.sharedDependencies)) {
			const deps = firstSection.sharedDependencies as string[];
			if (!deps.includes(name)) deps.push(name);
		}
		if (!shared.some((s) => s.componentName === name || s.path === componentPath)) {
			shared.push({
				path: componentPath,
				componentName: name,
				content: buildSharedSummary(name, partBindings, states),
				name
			});
		}
		const addedProps: string[] = [];
		for (const b of partBindings) {
			const key = `${String(b.component ?? '')}|${String(b.kind ?? '')}|${String(b.prop ?? '')}`;
			if (existingKeys.has(key)) continue;
			existingKeys.add(key);
			bindings.push(b);
			addedProps.push(String(b.prop ?? ''));
		}
		if (components && !components.some((c) => c.component === componentPath)) {
			components.push({
				component: componentPath,
				actions: partBindings.filter((b) => b.kind === 'action').map((b) => `${b.prop} -> ${b.factory}.${b.step}`),
				fields: partBindings.filter((b) => b.kind === 'field').map((b) => `${b.prop} -> ${b.factory}.${b.step}`),
				missingFactories: []
			});
		}
		adopted.push({
			name,
			componentPath,
			acceptedBuild: acc.build,
			acceptedCommit: acc.commit,
			addedProps,
			alreadyPresent
		});
	}

	updated.parts = partsList;
	updated.shared = shared;
	const serialized = JSON.stringify(updated, null, 2) + '\n';
	const afterSha256 = sha256Of(serialized);
	if (options.outPath) {
		mkdirSync(dirname(options.outPath), { recursive: true });
		writeFileSync(options.outPath, serialized, 'utf8');
	}
	const summary = {
		planName: String(updated.name ?? wiring.target ?? 'unknown'),
		planPath: options.planPath,
		outPath: options.outPath,
		beforeSha256,
		afterSha256,
		adopted,
		preservedStates: states.length,
		preservedInventory: inventory.length
	};
	return { ...summary, diffText: formatDiff(summary), updatedPlan: updated };
}
