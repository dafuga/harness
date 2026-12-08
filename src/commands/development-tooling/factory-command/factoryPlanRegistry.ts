// @harness-uid u_kw7hf3onif
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type {
	FactoryPartContract,
	FactoryPlanRegistry,
	FactoryPlanRegistryEntry,
	FactoryPlannedPart,
	FactoryReuseMark
} from './factoryPlan.types';

function readRegistry(path: string): FactoryPlanRegistry {
	if (!existsSync(path)) return { schemaVersion: 1, parts: {} };
	const parsed = JSON.parse(readFileSync(path, 'utf8')) as Partial<FactoryPlanRegistry>;
	return { schemaVersion: 1, parts: parsed.parts ?? {} };
}

function compatibleContract(
	existing: FactoryPartContract,
	candidate: FactoryPartContract
): boolean {
	const hasAll = (have: string[], need: string[]) => need.every((item) => have.includes(item));
	return hasAll(existing.inputs, candidate.inputs) && hasAll(existing.outputs, candidate.outputs);
}

function resolveReuse(
	existing: FactoryPlanRegistryEntry | undefined,
	factoryName: string,
	part: FactoryPlannedPart
): { entry: FactoryPlanRegistryEntry; mark: FactoryReuseMark; contract: FactoryPartContract } {
	if (!existing || !compatibleContract(existing.contract, part.contract)) {
		const entry: FactoryPlanRegistryEntry = {
			unitId: part.unitId,
			unitKind: part.unitKind,
			status: 'planned',
			firstWriter: factoryName,
			owners: [factoryName],
			reuseMark: part.reuseMark,
			contract: part.contract
		};
		return { entry, mark: part.reuseMark, contract: part.contract };
	}
	const owners = existing.owners.includes(factoryName)
		? existing.owners
		: [...existing.owners, factoryName];
	let mark: FactoryReuseMark = existing.reuseMark;
	if (existing.status === 'built') mark = 'reuse-existing';
	else if (owners.length > 1) mark = 'new-shared';
	// First-writer-wins: preserve the original writer's contract and firstWriter metadata.
	const entry: FactoryPlanRegistryEntry = {
		...existing,
		owners,
		reuseMark: mark
	};
	return { entry, mark, contract: existing.contract };
}

/** Register planned factory parts in harness.build.registry.json with first-writer-wins semantics. */
export function registerFactoryPartsInRegistry(
	registryPath: string,
	factoryName: string,
	parts: FactoryPlannedPart[]
): FactoryPlannedPart[] {
	const registry = readRegistry(registryPath);
	const updated: FactoryPlannedPart[] = [];
	for (const part of parts) {
		const resolved = resolveReuse(registry.parts[part.unitId], factoryName, part);
		registry.parts[part.unitId] = resolved.entry;
		updated.push({
			...part,
			reuseMark: resolved.mark,
			contract: resolved.contract
		});
	}
	mkdirSync(dirname(registryPath), { recursive: true });
	writeFileSync(registryPath, `${JSON.stringify(registry, null, '\t')}\n`);
	return updated;
}

/** Mark passing new-shared or built parts as published in harness.build.registry.json. */
export function publishBuiltFactoryPart(
	registryPath: string,
	factoryName: string,
	part: FactoryPlannedPart
): void {
	const registry = readRegistry(registryPath);
	const existing = registry.parts[part.unitId];
	const baseOwners = existing ? existing.owners : [];
	const owners = baseOwners.includes(factoryName) ? baseOwners : [...baseOwners, factoryName];
	registry.parts[part.unitId] = {
		unitId: part.unitId,
		unitKind: part.unitKind,
		status: 'built',
		firstWriter: existing ? existing.firstWriter : factoryName,
		owners,
		reuseMark: existing ? existing.reuseMark : part.reuseMark,
		contract: existing ? existing.contract : part.contract
	};
	mkdirSync(dirname(registryPath), { recursive: true });
	writeFileSync(registryPath, `${JSON.stringify(registry, null, '\t')}\n`);
}
