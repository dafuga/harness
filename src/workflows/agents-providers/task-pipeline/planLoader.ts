// @harness-uid u_4fwudeq3lf
import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import type { UntrustedValue } from '../../../core/agents-providers/projectAssistant.types';
import { ExpectedCliError } from '../../../core/development-tooling/errors';
import type { PipelineModuleContract, PipelinePlan } from './taskPipeline.types';

const rawContractSchema = z.object({
	id: z.string().min(1).optional(),
	moduleNumber: z.number().int().positive(),
	wave: z.union([z.string().min(1), z.number().int().positive()]).transform(String),
	unit: z.string().min(1),
	title: z.string().min(1),
	dependsOn: z.array(z.union([z.string().min(1), z.number().int().positive()])).optional(),
	ownerFiles: z.array(z.string().min(1)).default([]),
	testFiles: z.array(z.string().min(1)).default([]),
	verificationCommand: z.string().min(1).optional(),
	wantedContract: z.record(z.string(), z.unknown())
});

const rawPlanSchema = z.object({
	feature: z.string().min(1),
	trackerItem: z.string().min(1),
	goal: z.string().min(1).optional(),
	designCommit: z.string().min(1).optional(),
	contracts: z.array(rawContractSchema).min(1)
});

export async function loadPipelinePlan(planPath: string): Promise<PipelinePlan> {
	const raw = await readFile(planPath, 'utf8');
	return parsePipelinePlan(JSON.parse(raw));
}

export function parsePipelinePlan(input: UntrustedValue): PipelinePlan {
	const parsed = rawPlanSchema.parse(input);
	const idByNumber = new Map<number, string>();
	const baseModules = parsed.contracts.map((item) => {
		const id = item.id ?? `M${String(item.moduleNumber).padStart(2, '0')}`;
		if (idByNumber.has(item.moduleNumber)) {
			throw new ExpectedCliError(`Duplicate moduleNumber ${item.moduleNumber} in plan.`);
		}
		idByNumber.set(item.moduleNumber, id);
		return { ...item, id };
	});
	assertDisjointOwnerFiles(baseModules);
	const modules = resolveDependencies(baseModules, idByNumber);
	const topologicalOrder = computeTopologicalOrder(modules);
	return {
		feature: parsed.feature,
		trackerItem: parsed.trackerItem,
		goal: parsed.goal,
		designCommit: parsed.designCommit,
		modules,
		topologicalOrder
	};
}

export function readyModules(
	plan: PipelinePlan,
	statuses: ReadonlyMap<string, string>
): PipelineModuleContract[] {
	const byId = new Map(plan.modules.map((mod) => [mod.id, mod]));
	const ready: PipelineModuleContract[] = [];
	for (const id of plan.topologicalOrder) {
		if (statuses.get(id) !== 'pending') continue;
		const mod = byId.get(id);
		if (!mod) continue;
		if (mod.dependsOn.every((dep) => statuses.get(dep) === 'landed')) {
			ready.push(mod);
		}
	}
	return ready;
}

function assertDisjointOwnerFiles(
	modules: readonly { id: string; ownerFiles: readonly string[] }[]
): void {
	const owners = new Map<string, string>();
	for (const mod of modules) {
		for (const file of mod.ownerFiles) {
			const existing = owners.get(file);
			if (existing && existing !== mod.id) {
				throw new ExpectedCliError(
					`Overlapping ownerFile "${file}" between ${existing} and ${mod.id}.`
				);
			}
			owners.set(file, mod.id);
		}
	}
}

function resolveDependencies(
	raw: readonly (z.infer<typeof rawContractSchema> & { id: string })[],
	idByNumber: ReadonlyMap<number, string>
): PipelineModuleContract[] {
	const knownIds = new Set(raw.map((item) => item.id));
	const waveOrder = distinctWaves(raw.map((item) => item.wave));
	const byWave = new Map<string, string[]>();
	for (const item of raw) {
		const list = byWave.get(item.wave) ?? [];
		list.push(item.id);
		byWave.set(item.wave, list);
	}
	return raw.map((item) => ({
		id: item.id,
		moduleNumber: item.moduleNumber,
		wave: item.wave,
		unit: item.unit,
		title: item.title,
		dependsOn: resolveModuleDeps(item, { idByNumber, knownIds, waveOrder, byWave }),
		ownerFiles: item.ownerFiles,
		testFiles: item.testFiles,
		verificationCommand: item.verificationCommand,
		wantedContract: item.wantedContract
	}));
}

function resolveModuleDeps(
	item: z.infer<typeof rawContractSchema> & { id: string },
	context: {
		idByNumber: ReadonlyMap<number, string>;
		knownIds: ReadonlySet<string>;
		waveOrder: readonly string[];
		byWave: ReadonlyMap<string, readonly string[]>;
	}
): string[] {
	if (item.dependsOn !== undefined) {
		return item.dependsOn.map((ref) => {
			const resolved = typeof ref === 'number' ? context.idByNumber.get(ref) : ref;
			if (!resolved || !context.knownIds.has(resolved)) {
				throw new ExpectedCliError(`Module ${item.id} depends on unknown module "${ref}".`);
			}
			return resolved;
		});
	}
	const waveIndex = context.waveOrder.indexOf(item.wave);
	if (waveIndex <= 0) return [];
	const priorWave = context.waveOrder[waveIndex - 1];
	return [...(context.byWave.get(priorWave) ?? [])];
}

function distinctWaves(waves: readonly string[]): string[] {
	return [...new Set(waves)].sort((left, right) =>
		left.localeCompare(right, undefined, { numeric: true, sensitivity: 'base' })
	);
}

function computeTopologicalOrder(modules: readonly PipelineModuleContract[]): string[] {
	const { inDegree, dependents } = buildDependencyGraph(modules);
	const queue = modules.filter((m) => inDegree.get(m.id) === 0).map((m) => m.id);
	const order: string[] = [];
	while (queue.length > 0) {
		const id = queue.shift()!;
		order.push(id);
		for (const next of dependents.get(id) ?? []) {
			const remaining = inDegree.get(next)! - 1;
			inDegree.set(next, remaining);
			if (remaining === 0) queue.push(next);
		}
	}
	if (order.length !== modules.length) {
		throw new ExpectedCliError('Module dependency graph contains a cycle.');
	}
	return order;
}

function buildDependencyGraph(modules: readonly PipelineModuleContract[]) {
	const inDegree = new Map<string, number>();
	const dependents = new Map<string, string[]>();
	for (const mod of modules) {
		inDegree.set(mod.id, mod.dependsOn.length);
		for (const dep of mod.dependsOn) {
			const list = dependents.get(dep) ?? [];
			list.push(mod.id);
			dependents.set(dep, list);
		}
	}
	return { inDegree, dependents };
}
