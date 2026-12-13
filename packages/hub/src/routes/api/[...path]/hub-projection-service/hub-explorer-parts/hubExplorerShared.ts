// @harness-uid u_exploredata2
import type { ComponentManifest } from '../../../../../../../../src/core/unitTypes';
import type { CatalogEntity } from '../../../../../../../desktop/src/models/development-tooling/Desktop.types';
import type { PlanRecord } from '../../../../../../../desktop/src/models/planning-collaboration/PlanningPort.types';
import type {
	ExplorerBuildPart,
	ExplorerContractField,
	ExplorerDeclaredTest,
	ExplorerDesignImage,
	ExplorerInventory,
	ExplorerPlanSheet,
	ExplorerStateRef
} from './hubExplorerParts.types';

export interface ExplorerIndexes {
	units: Map<string, ComponentManifest>;
	items: Map<string, CatalogEntity>;
	records: Map<string, PlanRecord>;
	parts: Map<string, ExplorerBuildPart>;
	partsByOwner: Map<string, ExplorerBuildPart[]>;
}

export function indexInventory(inventory: ExplorerInventory): ExplorerIndexes {
	const partsByOwner = new Map<string, ExplorerBuildPart[]>();
	for (const part of inventory.parts) {
		for (const owner of part.owners) {
			partsByOwner.set(owner, [...(partsByOwner.get(owner) ?? []), part]);
		}
	}
	return {
		units: new Map(inventory.units.map((unit) => [unit.id, unit])),
		items: new Map(inventory.items.map((item) => [item.id, item])),
		records: new Map(inventory.records.map((record) => [record.id, record])),
		parts: new Map(inventory.parts.map((part) => [part.unitId, part])),
		partsByOwner
	};
}

export function baseFields(item: CatalogEntity) {
	return {
		id: item.id,
		title: item.title,
		summary: item.summary,
		changed: item.changed,
		planned: item.planned,
		hasPlan: item.hasPlan,
		lifecycle: item.lifecycle,
		verification: item.verification,
		verificationNote: item.verificationNote,
		latestVersion: item.latestVersion,
		approvedVersion: item.approvedVersion
	};
}

/** The route a page unit serves, read from its owned +page path; null when it owns none. */
export function routeOf(unit: ComponentManifest | undefined): string | null {
	for (const path of unit?.owns.source ?? []) {
		const match =
			/\/routes\/(.+)\/\+page\.(?:svelte|[jt]sx?)$/.exec(path) ??
			/^routes\/(.+)\/\+page\.(?:svelte|[jt]sx?)$/.exec(path);
		if (match) return '/' + match[1];
		if (/\/routes\/\+page\.(?:svelte|[jt]sx?)$/.test(path)) return '/';
	}
	return null;
}

export function fieldsOf(items: unknown): ExplorerContractField[] {
	if (!Array.isArray(items)) return [];
	return items.flatMap((item) => {
		if (!item || typeof item !== 'object') return [];
		const field = item as Record<string, unknown>;
		if (typeof field.name !== 'string' || typeof field.type !== 'string') return [];
		return [
			{
				name: field.name,
				type: field.type,
				required: typeof field.required === 'boolean' ? field.required : null,
				description: typeof field.description === 'string' ? field.description : null
			}
		];
	});
}

export function contractOf(unit: ComponentManifest | undefined, record: PlanRecord | undefined) {
	const contract = (record?.contract ?? unit?.contract) as
		| { inputs?: unknown; outputs?: unknown; errors?: unknown }
		| undefined;
	return {
		inputs: fieldsOf(contract?.inputs),
		outputs: fieldsOf(contract?.outputs),
		errors: fieldsOf(contract?.errors)
	};
}

export function designImagesOf(record: PlanRecord | undefined): ExplorerDesignImage[] {
	return (record?.versions ?? []).flatMap((version) =>
		version.images.map((image) => ({
			version: version.version,
			state: image.state,
			viewport: image.viewport,
			sha256: image.sha256,
			bytes: image.bytes
		}))
	);
}

export function planSheetOf(record: PlanRecord | undefined): ExplorerPlanSheet | null {
	if (!record) return null;
	return {
		path: record.path,
		goal: record.goal,
		lifecycle: record.lifecycle,
		versions: record.versions.map((version) => ({
			version: version.version,
			createdAt: version.createdAt,
			generator: version.generator,
			approvalCurrent: version.approval?.current ?? false,
			images: designImagesOf({ ...record, versions: [version] })
		}))
	};
}

export function statesOf(inventory: ExplorerInventory, unitId: string): ExplorerStateRef[] {
	return inventory.scenarios
		.filter((scenario) => scenario.units.includes(unitId))
		.flatMap((scenario) =>
			scenario.states
				.filter((state) => !state.units || state.units.includes(unitId))
				.map((state) => ({
					scenarioId: scenario.id,
					id: state.id,
					title: state.title,
					coverage: state.coverage
				}))
		);
}

export function testsOf(inventory: ExplorerInventory, unitIds: string[]): ExplorerDeclaredTest[] {
	const wanted = new Set(unitIds);
	return inventory.scenarios
		.filter((scenario) => scenario.units.some((unit) => wanted.has(unit)))
		.flatMap((scenario) =>
			scenario.tests.map((test) => ({
				scenarioId: scenario.id,
				testId: test.id,
				kind: test.kind,
				runner: test.runner,
				target: test.target ?? null
			}))
		);
}

export function calloutsOf(unit: ComponentManifest | undefined, ix: ExplorerIndexes) {
	const callouts: { factory: string; stepUnitId: string; via: string }[] = [];
	for (const dependency of unit?.dependencies ?? []) {
		if (ix.units.get(dependency.unit)?.kind !== 'service') continue;
		const part = ix.parts.get(dependency.unit);
		for (const factory of part?.owners ?? []) {
			callouts.push({ factory, stepUnitId: dependency.unit, via: dependency.via });
		}
	}
	return callouts;
}
