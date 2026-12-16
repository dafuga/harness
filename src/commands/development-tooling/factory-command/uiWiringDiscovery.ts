// @harness-uid u_kw7hf3onif
import { readdirSync, lstatSync } from 'node:fs';
import { toKebabCase } from '../../../core/case';
import { collectComponents, SVELTE_PATH_RE } from './uiWiringGuard';
import { join } from 'node:path';
import { z } from 'zod';
import {
	discoverEndpoints,
	endpointToFactoryStep,
	safeDirs,
	safeRead,
	type DiscoveredEndpoint
} from './uiWiringEndpoints';
import { catalog } from './uiWiringRegistry';

export { endpointToFactoryStep, type DiscoveredEndpoint };

const segment = z.string().regex(/^[A-Za-z][\w-]{0,95}$/);
const port = z.string().trim().min(1).max(200);
const record = z.record(z.string(), z.unknown());

export type DiscoveredStep = {
	id: string;
	inputs: string[];
	outputs: string[];
	built?: boolean;
};

export type DiscoveredFactory = {
	name: string;
	source: 'design' | 'built' | 'registry';
	steps: DiscoveredStep[];
};

export type DiscoveryCatalog = {
	factories: DiscoveredFactory[];
	endpoints: DiscoveredEndpoint[];
};

const registryStep = z.object({
	id: segment,
	inputs: z.array(port).default([]),
	outputs: z.array(port).default([])
});
const registryEntry = z.object({ name: segment, steps: z.array(registryStep).max(256) });
const flatRegistryEntry = z.object({
	factory: segment,
	step: segment,
	inputs: z.array(port).default([]),
	outputs: z.array(port).default([])
});

function parseRegistryList(raw: unknown): unknown[] {
	if (Array.isArray(raw)) return raw;
	const rec = record.safeParse(raw).data;
	return Array.isArray(rec?.factories) ? rec.factories : [];
}

function parseRegistryData(raw: unknown): DiscoveredFactory[] {
	const byName = new Map<string, DiscoveredFactory>();
	for (const item of parseRegistryList(raw)) {
		const full = registryEntry.safeParse(item);
		if (full.success) {
			byName.set(full.data.name, {
				name: full.data.name,
				source: 'registry',
				steps: full.data.steps
			});
			continue;
		}
		const flat = flatRegistryEntry.safeParse(item);
		if (!flat.success) continue;
		const prev = byName.get(flat.data.factory) ?? {
			name: flat.data.factory,
			source: 'registry' as const,
			steps: []
		};
		prev.steps.push({ id: flat.data.step, inputs: flat.data.inputs, outputs: flat.data.outputs });
		byName.set(flat.data.factory, prev);
	}
	return [...byName.values()];
}

function discoverBuiltInDir(builtDir: string): DiscoveredFactory[] {
	const out: DiscoveredFactory[] = [];
	for (const name of safeDirs(builtDir)) {
		if (!segment.safeParse(name).success) continue;
		const stepsDir = join(builtDir, name, 'steps');
		const steps: DiscoveredStep[] = [];
		for (const stepId of safeDirs(stepsDir)) {
			if (!segment.safeParse(stepId).success) continue;
			if (safeRead(join(stepsDir, stepId, stepId + '.ts')))
				steps.push({ id: stepId, inputs: [], outputs: [], built: true });
		}
		if (steps.length) out.push({ name, source: 'built', steps });
	}
	return out;
}

function discoverAppRegistries(root: string, input?: Record<string, unknown>): DiscoveredFactory[] {
	const found: DiscoveredFactory[] = [];
	const files = [
		'factories.json',
		'factory-registry.json',
		'harness.factories.json',
		'designs/factories/registry.json'
	];
	for (const rel of files) {
		const text = safeRead(join(root, rel));
		if (!text) continue;
		try {
			found.push(...parseRegistryData(JSON.parse(text)));
		} catch {
			continue;
		}
	}
	for (const key of ['factoryRegistry', 'factories']) {
		if (input?.[key]) found.push(...parseRegistryData(input[key]));
	}
	return found;
}

function mergeStep(prev: DiscoveredFactory, step: DiscoveredStep): void {
	const existing = prev.steps.find((s) => s.id === step.id);
	if (!existing) {
		prev.steps.push({ ...step });
		return;
	}
	if (!existing.inputs.length && step.inputs.length) existing.inputs = step.inputs;
	if (!existing.outputs.length && step.outputs.length) existing.outputs = step.outputs;
	if (step.built) existing.built = true;
}

function mergeFactories(lists: DiscoveredFactory[][]): DiscoveredFactory[] {
	const map = new Map<string, DiscoveredFactory>();
	for (const list of lists) {
		for (const fac of list) {
			const prev = map.get(fac.name);
			if (!prev) map.set(fac.name, { ...fac, steps: fac.steps.map((s) => ({ ...s })) });
			else for (const step of fac.steps) mergeStep(prev, step);
		}
	}
	return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
}

function designEntries(root: string): DiscoveredFactory[] {
	return catalog(root).map((entry) => ({
		name: entry.name,
		source: 'design' as const,
		steps: entry.steps.map((s) => ({ id: s.id, inputs: s.inputs, outputs: s.outputs }))
	}));
}

export function discoverCatalog(root: string, input?: Record<string, unknown>): DiscoveryCatalog {
	const pkgLists: DiscoveredFactory[][] = [];
	for (const pkg of safeDirs(join(root, 'packages'))) {
		const pkgRoot = join(root, 'packages', pkg);
		pkgLists.push(
			designEntries(pkgRoot),
			discoverBuiltInDir(join(pkgRoot, 'output/built-factories'))
		);
	}
	const factories = mergeFactories([
		designEntries(root),
		...pkgLists,
		discoverAppRegistries(root, input),
		discoverBuiltInDir(join(root, 'output/built-factories'))
	]);
	return { factories, endpoints: discoverEndpoints(root, input) };
}

function registeredSource(file: string) {
	try {
		const unit = record.parse(JSON.parse(safeRead(file) ?? 'null'));
		if (unit.kind !== 'component' || unit.status !== 'active') return undefined;
		const paths = z.array(z.string()).parse(record.parse(unit.owns).source);
		return paths.find((path) => SVELTE_PATH_RE.test(path));
	} catch {
		return undefined;
	}
}

function registeredComponents(root: string, names: Set<string>) {
	const dir = join(root, 'specification/units');
	if (!names.size || !lstatSync(dir, { throwIfNoEntry: false })?.isDirectory()) return [];
	const suffixes = [...names].map((name) => toKebabCase(name) + '.json');
	const found: string[] = [];
	for (const file of readdirSync(dir).sort()) {
		if (!file.includes('component.') || !suffixes.some((suffix) => file.endsWith(suffix))) continue;
		const source = registeredSource(join(dir, file));
		if (source && names.has(source.split('/').at(-1)!.slice(0, -7))) found.push(source);
	}
	return found;
}

export function discoverComponents(
	root: string,
	input: Record<string, unknown>,
	items: { component?: string; listOwner?: string }[]
) {
	const supplied = collectComponents(input);
	const names = new Set(supplied.map((path) => path.split('/').at(-1)!.slice(0, -7)));
	for (const item of items) {
		if (item.component) names.add(item.component);
		else if (item.listOwner) names.add(item.listOwner);
	}
	const registered = registeredComponents(root, names);
	const paths = supplied.filter(
		(path) => !registered.some((p) => p.endsWith(path.slice(path.lastIndexOf('/'))))
	);
	return [...registered, ...paths];
}
