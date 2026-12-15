// @harness-uid u_kw7hf3onif
import { join } from 'node:path';
import { z } from 'zod';
import {
	discoverEndpoints,
	endpointToFactoryStep,
	safeDirs,
	safeRead,
	type DiscoveredEndpoint
} from './uiWiringEndpoints';
import { execFileSync } from 'node:child_process';
import { catalog, readModels, liveOwners, availableComponent } from './uiWiringRegistry';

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

function sharedFiles(root: string) {
	try {
		const files = execFileSync('git', ['ls-files', '--stage', '-z', '--', '*.svelte'], {
			cwd: root,
			encoding: 'utf8',
			timeout: 5000,
			maxBuffer: 4 * 1024 * 1024,
			stdio: ['ignore', 'pipe', 'pipe']
		});
		return files.split('\0').flatMap((entry) => {
			const path =
				/^100(?:644|755) [a-f0-9]+ 0\t((?:packages\/[\w-]+\/)?src\/(?:lib\/)?(?:built\/)?components\/(?:[\w-]+\/)*([A-Z]\w*)\.svelte)$/.exec(
					entry
				);
			if (!path) return [];
			const [, file, name] = path;
			const icon = /icon/i.test(name);
			if (!icon && !/\/(?:built\/components|shared(?:-[\w-]+)?)\//.test(file)) return [];
			return [{ name, path: file, kind: icon ? 'icon' : 'component' }];
		});
	} catch {
		return [];
	}
}

import { recoverControls } from './uiWiringDataFields';
export function planningIndexes(root: string, output: unknown, manifest?: unknown) {
	const data = record.parse(output);
	const board = record.safeParse(manifest).data;
	const owners = liveOwners(root, String(board?.page ?? board?.name ?? ''));
	const key = 'DOM element inventory';
	if (board && Array.isArray(data[key]))
		data[key] = recoverControls(root, board, data[key], owners);
	const shared = 'shared library index',
		modules = 'repo modules index';
	const entries = z.array(z.looseObject({ name: z.string() }));
	const files = sharedFiles(root);
	const library = entries
		.parse(data[shared] ?? [])
		.filter((row) => availableComponent(root, row.path));
	const existing = new Set(library.map((row) => row.name));
	const additions = files.filter((row) => !existing.has(row.name));
	return {
		...data,
		[shared]: [...library, ...additions].filter((row) => row.name !== board?.page),
		[modules]: [...entries.parse(data[modules] ?? []), ...readModels(root), ...owners]
	};
}
