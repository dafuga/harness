import { listFactoryModules } from '@dafuga01/factory-runtime/modules/factoryModules';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import type { FactorySpecJson } from './readLiveProjectParts.types';
import type {
	ExplorerDesignStepSummary,
	ExplorerSharedModuleSummary
} from './readProjectCatalogData.types';

const RETIRED_PAGE_FACTORY_RE = /^(?:HubPagesShellFactory|Hub[A-Z]\w*PageFactory)$/;
const SKIP_DIRS = new Set(['node_modules', 'test', 'tests']);

function isProductionSource(name: string): boolean {
	return (name.endsWith('.ts') || name.endsWith('.svelte')) && !name.includes('.test.');
}

function collectSourceFiles(dir: string, out: string[]): void {
	if (!existsSync(dir)) return;
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		if (SKIP_DIRS.has(entry.name) || entry.name.startsWith('.')) continue;
		const full = join(dir, entry.name);
		if (entry.isDirectory()) collectSourceFiles(full, out);
		else if (isProductionSource(entry.name)) out.push(full);
	}
}

function scanModuleUsage(root: string): Map<string, Set<string>> {
	const files: string[] = [];
	const pkgDir = join(root, 'packages');
	if (existsSync(pkgDir)) {
		for (const entry of readdirSync(pkgDir, { withFileTypes: true })) {
			if (entry.isDirectory() && entry.name !== 'factory-runtime') {
				collectSourceFiles(join(pkgDir, entry.name, 'src'), files);
			}
		}
	}
	collectSourceFiles(join(root, 'scripts'), files);
	const usage = new Map<string, Set<string>>();
	const re = /from\s+['"]@dafuga01\/factory-runtime\/modules\/([A-Za-z0-9_-]+)['"]/g;
	for (const file of files) {
		const text = readFileSync(file, 'utf8');
		if (!text.includes('@dafuga01/factory-runtime/modules/')) continue;
		const owner = basename(file)
			.replace(/\.(svelte|ts)$/, '')
			.split('.')[0]!;
		for (const match of text.matchAll(re)) {
			const set = usage.get(match[1]!) ?? new Set<string>();
			set.add(owner);
			usage.set(match[1]!, set);
		}
	}
	return usage;
}

/** Read declared shared factory modules and their live production importers. */
export function readSharedModules(root: string): ExplorerSharedModuleSummary[] {
	const usage = scanModuleUsage(root);
	return listFactoryModules().map((mod) => ({
		name: mod.name,
		job: mod.job,
		file: mod.file,
		inputs: [...mod.inputs],
		outputs: [...mod.outputs],
		usedBy: [...(usage.get(basename(mod.file, '.ts')) ?? [])].sort()
	}));
}

type RawStep = { id?: string; summary?: string; kind?: string; placement?: string };
type StepAccum = { summary: string; kind: string; placement: string; facs: Set<string> };

function recordFactorySteps(
	specPath: string,
	fallback: string,
	byId: Map<string, StepAccum>
): number {
	const spec = JSON.parse(readFileSync(specPath, 'utf8')) as FactorySpecJson;
	const factoryName = spec.name ?? fallback;
	let count = 0;
	for (const raw of (spec.steps ?? []) as RawStep[]) {
		if (!raw.id) continue;
		count++;
		const prev = byId.get(raw.id);
		if (prev) prev.facs.add(factoryName);
		else {
			byId.set(raw.id, {
				summary: raw.summary ?? '',
				kind: raw.kind ?? 'code',
				placement: raw.placement ?? 'server',
				facs: new Set([factoryName])
			});
		}
	}
	return count;
}

/** Read design steps across active factory specs, grouped by step ID. */
export function readDesignSteps(root: string): {
	steps: ExplorerDesignStepSummary[];
	totalSteps: number;
} {
	const dir = join(root, 'designs', 'factories');
	if (!existsSync(dir)) return { steps: [], totalSteps: 0 };
	const byId = new Map<string, StepAccum>();
	let totalSteps = 0;
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		if (!entry.isDirectory() || RETIRED_PAGE_FACTORY_RE.test(entry.name)) continue;
		const specPath = join(dir, entry.name, 'factory.json');
		if (existsSync(specPath)) totalSteps += recordFactorySteps(specPath, entry.name, byId);
	}
	const steps = [...byId.entries()]
		.map(([id, info]) => ({
			id,
			summary: info.summary,
			kind: info.kind,
			placement: info.placement,
			factories: [...info.facs].sort()
		}))
		.sort((a, b) => b.factories.length - a.factories.length || a.id.localeCompare(b.id));
	return { steps, totalSteps };
}
