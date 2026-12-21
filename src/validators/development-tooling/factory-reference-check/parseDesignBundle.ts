// @harness-uid u_srmhlkz2lx
import type {
	DeclaredComponentInfo,
	DeclaredFactoryRef,
	PageDesignDeclaration
} from '../FactoryReferenceCheckValidator.types';
import {
	detectPlannedMarker,
	extractFactoryNames,
	isRecord,
	normalizePageKey,
	toStringList
} from './parseMarkers';

function parseBundlePart(
	item: unknown,
	side: 'client' | 'server',
	page: string,
	source: string
): DeclaredFactoryRef | undefined {
	if (!isRecord(item) || typeof item.name !== 'string') return undefined;
	const text = [item.responsibility, item.recommendation, item.inputs, item.outputs]
		.filter((v): v is string => typeof v === 'string')
		.join(' ');
	const plannedReason = detectPlannedMarker(text, item.planned, item.status);
	return {
		name: item.name.trim(),
		side,
		group: side === 'server' ? 'server' : 'shared',
		planned: Boolean(plannedReason),
		...(plannedReason ? { plannedReason } : {}),
		source,
		page
	};
}

function parseBundleComponents(items: unknown): DeclaredComponentInfo[] {
	return (Array.isArray(items) ? items : []).filter(isRecord).map((comp) => ({
		name: String(comp.name ?? ''),
		props: toStringList(comp.props),
		factoryRefs: extractFactoryNames(
			[comp.inputs, comp.outputs, comp.reads, comp.writes, ...toStringList(comp.sources)]
				.filter((v): v is string => typeof v === 'string')
				.join(' ')
		),
		dataParts: []
	}));
}

/** Parses a Harness prototype bundle JSON (prototypeSchema format). */
export function parsePrototypeBundleJson(raw: unknown, source: string): PageDesignDeclaration[] {
	if (!isRecord(raw) || !isRecord(raw.plans)) return [];
	const pages: PageDesignDeclaration[] = [];
	for (const [pageId, planObj] of Object.entries(raw.plans)) {
		if (!isRecord(planObj)) continue;
		const page = normalizePageKey(pageId);
		const appRefs = (Array.isArray(planObj.app) ? planObj.app : []).flatMap((item) => {
			const ref = parseBundlePart(item, 'client', page, source);
			return ref ? [ref] : [];
		});
		const serverRefs = (Array.isArray(planObj.server) ? planObj.server : []).flatMap((item) => {
			const ref = parseBundlePart(item, 'server', page, source);
			return ref ? [ref] : [];
		});
		pages.push({
			page,
			source,
			factories: [...appRefs, ...serverRefs],
			components: parseBundleComponents(planObj.components),
			dataParts: []
		});
	}
	return pages;
}
