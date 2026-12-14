// @harness-uid u_exploredata3
import type { ComponentManifest } from '../../../../../../../../src/core/unitTypes';
import type { CatalogEntity } from '../../../../../../../desktop/src/models/development-tooling/Desktop.types';
import type {
	ExplorerComponentDetail,
	ExplorerFactoryDetail,
	ExplorerFactorySource,
	ExplorerInventory,
	ExplorerPageDetail,
	ExplorerRecordedPreview
} from './hubExplorerParts.types';
import partPreviewManifestJson from '../../../../../lib/generated/partPreviewManifest.json';

const partPreviewManifest = partPreviewManifestJson as Record<string, ExplorerRecordedPreview>;

function resolveDetailPreview(
	item: Pick<CatalogEntity, 'id' | 'title'>,
	existing: ExplorerRecordedPreview | null
): ExplorerRecordedPreview | null {
	const keys = [
		item.title,
		item.id,
		item.id.split('/').at(-1)?.replace(/\.svelte$/, '') ?? ''
	].filter(Boolean);
	for (const key of keys) {
		const hit = partPreviewManifest[key];
		if (hit) return { ...existing, ...hit };
	}
	return existing;
}
import {
	baseFields,
	calloutsOf,
	contractOf,
	designImagesOf,
	planSheetOf,
	routeOf,
	statesOf,
	testsOf,
	type ExplorerIndexes
} from './hubExplorerShared';

export function pageDetailOf(
	item: CatalogEntity,
	ix: ExplorerIndexes,
	inventory: ExplorerInventory
): ExplorerPageDetail {
	const unit = ix.units.get(item.id);
	const record = ix.records.get(item.id);
	const componentsUsed = (unit?.dependencies ?? []).flatMap((dependency) => {
		const target = ix.items.get(dependency.unit);
		if (!target || target.category !== 'components') return [];
		return [{ id: target.id, title: target.title, category: target.category, via: dependency.via }];
	});
	return {
		...baseFields(item),
		route: routeOf(unit),
		composition: unit?.composition
			? { level: unit.composition.level, uses: [...(unit.composition.uses ?? [])] }
			: null,
		componentsUsed,
		contract: contractOf(unit, record),
		states: statesOf(inventory, item.id),
		previews: {
			design: designImagesOf(record),
			recorded: resolveDetailPreview(item, unit?.preview ?? null)
		},
		plan: planSheetOf(record),
		factoryCallouts: calloutsOf(unit, ix),
		declaredTests: testsOf(inventory, [item.id])
	};
}

export function componentDetailOf(
	item: CatalogEntity,
	ix: ExplorerIndexes,
	inventory: ExplorerInventory
): ExplorerComponentDetail {
	const unit = ix.units.get(item.id);
	const record = ix.records.get(item.id);
	const contract = contractOf(unit, record);
	const byFactory = new Map<
		string,
		{ name: string; stepUnitIds: string[]; firstWriter: string | null }
	>();
	for (const part of inventory.parts.filter((candidate) => candidate.unitId === item.id)) {
		for (const name of part.owners) {
			const current = byFactory.get(name) ?? {
				name,
				stepUnitIds: [],
				firstWriter: part.firstWriter
			};
			current.stepUnitIds.push(part.unitId);
			byFactory.set(name, current);
		}
	}
	const resolvedPreview = resolveDetailPreview(item, unit?.preview ?? null);
	return {
		...baseFields(item),
		preview: resolvedPreview,
		responsibility: unit?.responsibility ?? item.summary,
		inputs: contract.inputs,
		outputs: contract.outputs,
		errors: contract.errors,
		states: statesOf(inventory, item.id),
		usage: usageOf(unit, ix),
		screenshots: { design: designImagesOf(record), recorded: resolvedPreview },
		factories: [...byFactory.values()],
		declaredTests: testsOf(inventory, [item.id])
	};
}

function usageOf(unit: ComponentManifest | undefined, ix: ExplorerIndexes) {
	if (!unit) return [];
	const usage: ExplorerComponentDetail['usage'] = [];
	for (const other of ix.units.values()) {
		if (other.id === unit.id) continue;
		const target = ix.items.get(other.id);
		const entry = {
			id: other.id,
			title: target?.title ?? other.title,
			category: target?.category ?? null
		};
		const usedBy = other.dependencies.find((dependency) => dependency.unit === unit.id);
		if (usedBy) usage.push({ ...entry, direction: 'used-by' as const, via: usedBy.via });
		const uses = unit.dependencies.find((dependency) => dependency.unit === other.id);
		if (uses) usage.push({ ...entry, direction: 'uses' as const, via: uses.via });
	}
	return usage;
}

export function factoryDetailOf(
	factory: ExplorerFactorySource,
	ix: ExplorerIndexes,
	inventory: ExplorerInventory
): ExplorerFactoryDetail {
	const owned = ix.partsByOwner.get(factory.name) ?? [];
	// Only service units are factory steps; other units a factory built are not steps.
	const stepUnitIds = owned
		.filter((part) => ix.units.get(part.unitId)?.kind === 'service')
		.map((part) => part.unitId);
	const stepSet = new Set(stepUnitIds);
	const consumers = [...ix.units.values()]
		.filter((unit) => unit.dependencies.some((dependency) => stepSet.has(dependency.unit)))
		.map((unit) => ({
			unitId: unit.id,
			title: ix.items.get(unit.id)?.title ?? unit.title,
			kind: unit.kind
		}));
	const mockModes = [
		...new Set(
			factory.steps.map((step) => step.mockMode).filter((mode): mode is string => Boolean(mode))
		)
	];
	const mode: 'mock' | 'live' | null =
		factory.mode ?? (mockModes.includes('live') ? 'live' : mockModes.length ? 'mock' : null);
	return {
		id: factory.name,
		name: factory.name,
		summary: factory.summary,
		mode,
		stepCount: factory.steps.length,
		apiRequests: [
			...new Set(
				factory.steps.map((step) => step.apiRequest).filter((api): api is string => Boolean(api))
			)
		],
		mockModes,
		consumerCount: consumers.length,
		approved: factory.approved,
		built: factory.lastRun !== null,
		status: factory.lastRun?.status ?? owned.find((part) => part.status)?.status ?? null,
		steps: factory.steps.map((step) => ({
			...step,
			name: step.name ?? null,
			placement: step.placement ?? null,
			mockMode: step.mockMode ?? null,
			apiRequest: step.apiRequest ?? null
		})),
		interface: {
			inputs: factory.interfaceInputs,
			outputs: factory.interfaceOutputs,
			errors: factory.interfaceErrors
		},
		stepUnitIds,
		consumers,
		tests: testsOf(inventory, stepUnitIds),
		lastRun: factory.lastRun
	};
}
