import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { FactoryBuildReceipt, FactoryBuildStatusStore } from './factoryBuild.types';
import type { FactoryPlanRegistry, FactoryPlanRegistryEntry, FactoryUnitKind } from './factoryPlan.types';

type BuiltStep = FactoryBuildReceipt['steps'][number];

/** Legacy page-shaped Hub factories that are retired (marked retired, never deleted). */
export const RETIRED_PAGE_FACTORIES: ReadonlySet<string> = new Set([
	'AgentsFactory',
	'HomeFactory',
	'HubhomeFactory',
	'HubpersonalFactory',
	'HubPagesShellFactory',
	'HubProjectsPageFactory',
	'HubRemindersPageFactory',
	'HubScheduledPageFactory',
	'HubSettingsPageFactory',
	'HubTasksPageFactory',
	'NeedsYouAnswerFactory',
	'PlansFactory',
	'ProjectDetailFactory',
	'RemindersFactory',
	'SyncFactory',
	'TaskDetailFactory',
	'TasksFactory',
	'VaultFactory',
	'VaultRequestsFactory'
]);

export interface FactoryRegistrySyncSummary {
	built: string[];
	retired: string[];
	codeOnly: Array<{ name: string; reason: string }>;
	noReceipt: string[];
	registryUnits: number;
	statusBuiltCount: number;
}

function sha256File(filePath: string): string {
	return createHash('sha256').update(readFileSync(filePath)).digest('hex');
}

function listDirs(dir: string): string[] {
	if (!existsSync(dir)) return [];
	return readdirSync(dir, { withFileTypes: true })
		.filter((d) => d.isDirectory())
		.map((d) => d.name)
		.sort();
}

function listStepIds(factoryOutDir: string): string[] {
	const stepsDir = join(factoryOutDir, 'steps');
	if (!existsSync(stepsDir)) return [];
	return listDirs(stepsDir).filter((stepId) => existsSync(join(stepsDir, stepId, `${stepId}.ts`)));
}

function unitKindFromId(unitId: string): FactoryUnitKind {
	const prefix = unitId.split('.')[0];
	const valid: FactoryUnitKind[] = ['service', 'endpoint', 'job', 'store', 'adapter', 'helper', 'model'];
	return valid.includes(prefix as FactoryUnitKind) ? (prefix as FactoryUnitKind) : 'adapter';
}

function readExistingRegistry(registryPath: string): FactoryPlanRegistry {
	if (!existsSync(registryPath)) return { schemaVersion: 1, parts: {} };
	const parsed = JSON.parse(readFileSync(registryPath, 'utf8')) as Partial<FactoryPlanRegistry>;
	return { schemaVersion: 1, parts: parsed.parts ?? {} };
}

function verifyPassedReceiptSteps(
	factoryOutDir: string,
	receipt: FactoryBuildReceipt
): { ok: true; steps: BuiltStep[] } | { ok: false; reason: string } {
	if (receipt.status !== 'complete') {
		return { ok: false, reason: `receipt status is "${receipt.status}" (expected "complete")` };
	}
	const steps = Array.isArray(receipt.steps) ? receipt.steps : [];
	if (steps.length === 0) return { ok: false, reason: 'receipt has 0 steps' };
	for (const step of steps) {
		if (step.status !== 'passed') {
			return { ok: false, reason: `step "${step.stepId}" status is "${step.status}"` };
		}
		const localPath = join(factoryOutDir, 'steps', step.stepId, `${step.stepId}.ts`);
		const filePath = existsSync(localPath) ? localPath : step.modulePath;
		if (!filePath || !existsSync(filePath)) {
			return { ok: false, reason: `missing step file for "${step.stepId}"` };
		}
		if (typeof step.codeSha256 === 'string' && step.codeSha256.length === 64) {
			const actual = sha256File(filePath);
			if (actual !== step.codeSha256) {
				return {
					ok: false,
					reason: `code hash mismatch on "${step.stepId}" (receipt=${step.codeSha256.slice(0, 10)}, file=${actual.slice(0, 10)})`
				};
			}
		}
	}
	return { ok: true, steps };
}

function upsertPart(
	parts: Record<string, FactoryPlanRegistryEntry>,
	factoryName: string,
	unitId: string,
	status: FactoryPlanRegistryEntry['status'],
	responsibility: string
): void {
	const existing = parts[unitId];
	const owners = existing
		? existing.owners.includes(factoryName)
			? existing.owners
			: [...existing.owners, factoryName]
		: [factoryName];
	parts[unitId] = {
		unitId,
		unitKind: existing?.unitKind ?? unitKindFromId(unitId),
		status,
		firstWriter: existing?.firstWriter ?? factoryName,
		owners,
		reuseMark: existing?.reuseMark ?? 'factory-specific',
		contract: existing?.contract ?? { responsibility, inputs: [], outputs: [], errors: [] }
	};
}

function defaultUnitId(factoryName: string, stepId: string): string {
	return `adapter.${factoryName.toLowerCase()}-${stepId}`;
}

function markRetiredParts(parts: Record<string, FactoryPlanRegistryEntry>, factoryName: string): void {
	let matched = false;
	for (const entry of Object.values(parts)) {
		if (entry.firstWriter === factoryName || entry.owners.includes(factoryName)) {
			entry.status = 'retired';
			matched = true;
		}
	}
	if (!matched) {
		upsertPart(parts, factoryName, `adapter.${factoryName.toLowerCase()}`, 'retired', `Retired legacy factory ${factoryName}`);
	}
}

/** Rebuild harness.build.registry.json and output/built-factories/status.json strictly from receipts on disk. */
export function syncFactoryRegistryFromReceipts(root: string): FactoryRegistrySyncSummary {
	const registryPath = join(root, 'harness.build.registry.json');
	const builtRoot = join(root, 'output', 'built-factories');
	const designsRoot = join(root, 'designs', 'factories');
	const statusPath = join(builtRoot, 'status.json');
	const registry = readExistingRegistry(registryPath);
	const allNames = [...new Set([...listDirs(designsRoot), ...listDirs(builtRoot)])].sort();

	const built: string[] = [];
	const retired: string[] = [];
	const codeOnly: Array<{ name: string; reason: string }> = [];
	const noReceipt: string[] = [];

	for (const name of allNames) {
		if (RETIRED_PAGE_FACTORIES.has(name)) {
			retired.push(name);
			markRetiredParts(registry.parts, name);
			continue;
		}
		const outDir = join(builtRoot, name);
		const receiptPath = join(outDir, 'receipt.json');
		const stepIds = listStepIds(outDir);
		if (existsSync(receiptPath)) {
			const receipt = JSON.parse(readFileSync(receiptPath, 'utf8')) as FactoryBuildReceipt;
			const check = verifyPassedReceiptSteps(outDir, receipt);
			if (check.ok) {
				built.push(name);
				for (const step of check.steps) {
					upsertPart(registry.parts, name, step.unitId || defaultUnitId(name, step.stepId), 'built', step.name || step.stepId);
				}
				continue;
			}
			codeOnly.push({ name, reason: check.reason });
			for (const stepId of stepIds) {
				upsertPart(registry.parts, name, defaultUnitId(name, stepId), 'planned', `${name} ${stepId}`);
			}
			continue;
		}
		if (stepIds.length > 0) {
			codeOnly.push({ name, reason: 'no receipt.json' });
			for (const stepId of stepIds) {
				upsertPart(registry.parts, name, defaultUnitId(name, stepId), 'planned', `${name} ${stepId}`);
			}
		} else {
			noReceipt.push(name);
			upsertPart(registry.parts, name, `adapter.${name.toLowerCase()}`, 'planned', `${name} (designed, no receipt)`);
		}
	}

	const sortedParts = Object.fromEntries(
		Object.keys(registry.parts)
			.sort()
			.map((k) => [k, registry.parts[k]])
	);
	mkdirSync(dirname(registryPath), { recursive: true });
	writeFileSync(registryPath, `${JSON.stringify({ schemaVersion: 1, parts: sortedParts }, null, '\t')}\n`);

	const statusStore: FactoryBuildStatusStore = { schemaVersion: 1, factoriesBuilt: [...built].sort() };
	mkdirSync(dirname(statusPath), { recursive: true });
	writeFileSync(statusPath, `${JSON.stringify(statusStore, null, '\t')}\n`);

	return {
		built,
		retired,
		codeOnly,
		noReceipt,
		registryUnits: Object.keys(sortedParts).length,
		statusBuiltCount: built.length
	};
}
