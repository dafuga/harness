// @harness-uid u_exploredata1
import { hubFail } from '../../../../../utils/development-tooling/hubJson';
import type { CatalogEntity } from '../../../../../../../desktop/src/models/development-tooling/Desktop.types';
import type {
	ExplorerComponentSummary,
	ExplorerFactoryDetail,
	ExplorerFactorySummary,
	ExplorerInventory,
	ExplorerOverview,
	ExplorerPageSummary,
	ExplorerPartDetail,
	ExplorerPartKind,
	ExplorerPartsData,
	ExplorerRecordedPreview
} from './hubExplorerParts.types';
import partPreviewManifestJson from '../../../../../lib/generated/partPreviewManifest.json';

const partPreviewManifest = partPreviewManifestJson as Record<string, ExplorerRecordedPreview>;

export function resolveStaticPartPreview(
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
import { componentDetailOf, factoryDetailOf, pageDetailOf } from './hubExplorerDetails';
import { baseFields, indexInventory, routeOf, type ExplorerIndexes } from './hubExplorerShared';

/** Derive every explorer DTO from already-loaded inventory; reads nothing, invents nothing. */
export function buildExplorerParts(
	inventory: ExplorerInventory,
	projectId: string,
	commit: string,
	projectName?: string
): ExplorerPartsData {
	const resolvedProjectName = projectName?.trim() || projectId;
	const ix = indexInventory(inventory);
	const listedPages = inventory.listed.filter((item) => item.category === 'pages');
	const listedComponents = inventory.listed.filter((item) => item.category === 'components');
	const changedParts = inventory.listed
		.filter((item) => item.changed)
		.map((item) => {
			const preview = resolveStaticPartPreview(item, ix.units.get(item.id)?.preview ?? null);
			return {
				id: item.id,
				title: item.title,
				kind: item.kind,
				category: item.category,
				...(preview ? { preview } : {})
			};
		});
	const overview: ExplorerOverview = {
		schema: 1,
		projectId,
		projectName: resolvedProjectName,
		commit,
		status:
			listedPages.length + listedComponents.length + inventory.factories.length ? 'ready' : 'empty',
		counts: {
			pages: listedPages.length,
			components: listedComponents.length,
			factories: inventory.factories.length,
			changed: changedParts.length,
			planned: inventory.items.filter((item) => item.planned).length,
			withPlan: inventory.listed.filter((item) => item.hasPlan).length
		},
		changedParts
	};
	const factoryDetails = inventory.factories.map((factory) => ({
		...factoryDetailOf(factory, ix, inventory),
		projectName: resolvedProjectName
	}));
	return {
		schema: 1,
		projectId,
		projectName: resolvedProjectName,
		commit,
		overview,
		pages: listedPages.map((item) => ({ ...pageSummaryOf(item, ix), projectName: resolvedProjectName })),
		components: listedComponents.map((item) => ({ ...componentSummaryOf(item, ix), projectName: resolvedProjectName })),
		factories: factoryDetails.map(factorySummaryOf),
		details: {
			pages: listedPages.map((item) => ({ ...pageDetailOf(item, ix, inventory), projectName: resolvedProjectName })),
			components: listedComponents.map((item) => ({ ...componentDetailOf(item, ix, inventory), projectName: resolvedProjectName })),
			factories: factoryDetails
		}
	};
}

/** Resolve one detail by its stable scoped id; unknown and traversal ids are simply absent. */
export function findExplorerPart(
	data: ExplorerPartsData,
	kind: ExplorerPartKind,
	partId: string
): ExplorerPartDetail {
	if (!partId || partId.length > 200 || /[\s\\]/.test(partId) || partId.includes('..')) {
		return hubFail('not-found');
	}
	const found = data.details[kind].find((detail) => detail.id === partId);
	if (!found) return hubFail('not-found');
	return found;
}

export function pageSummaryOf(item: CatalogEntity, ix: ExplorerIndexes): ExplorerPageSummary {
	const existing = ix.units.get(item.id)?.preview ?? null;
	const preview = resolveStaticPartPreview(item, existing);
	return {
		...baseFields(item),
		route: routeOf(ix.units.get(item.id)),
		...(preview ? { preview } : {})
	};
}

export function componentSummaryOf(
	item: CatalogEntity,
	ix: ExplorerIndexes
): ExplorerComponentSummary {
	const existing = ix.units.get(item.id)?.preview ?? null;
	return { ...baseFields(item), preview: resolveStaticPartPreview(item, existing) };
}

function factorySummaryOf(detail: ExplorerFactoryDetail): ExplorerFactorySummary {
	const preview = resolveStaticPartPreview({ id: detail.id, title: detail.name }, null);
	return {
		id: detail.id,
		name: detail.name,
		summary: detail.summary,
		...(detail.projectName ? { projectName: detail.projectName } : {}),
		...(preview ? { preview } : {}),
		mode: detail.mode ?? null,
		stepCount: detail.stepCount,
		apiRequests: detail.apiRequests,
		mockModes: detail.mockModes,
		consumerCount: detail.consumerCount,
		approved: detail.approved,
		built: detail.built,
		status: detail.status
	};
}
