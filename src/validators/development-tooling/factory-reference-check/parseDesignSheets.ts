// @harness-uid u_srmhlkz2lx
import type {
	DeclaredComponentInfo,
	DeclaredFactoryRef,
	PageDesignDeclaration
} from '../FactoryReferenceCheckValidator.types';
import { parsePrototypeBundleJson } from './parseDesignBundle';
import { parseGroupedFactoryMap } from './parseDesignHtml';

export { parsePrototypeBundleJson } from './parseDesignBundle';
import {
	detectPlannedMarker,
	extractFactoryNames,
	isRecord,
	normalizePageKey,
	toStringList
} from './parseMarkers';

function contractMeta(
	contracts: Record<string, unknown>,
	name: string
): { plannedReason?: string } {
	const raw = contracts[name];
	if (!isRecord(raw)) return {};
	const desc = typeof raw.description === 'string' ? raw.description : '';
	const plannedReason = detectPlannedMarker(desc, raw.planned, raw.status);
	return plannedReason ? { plannedReason } : {};
}

function buildHubFactoryRef(
	name: string,
	kind: 'a' | 's',
	metaCtx: { page: string; source: string; viaShell: boolean },
	contracts: Record<string, unknown>
): DeclaredFactoryRef {
	const meta = contractMeta(contracts, name);
	return {
		name,
		side: kind === 's' ? 'server' : 'client',
		group: kind === 's' ? 'server' : 'shared',
		planned: Boolean(meta.plannedReason),
		...(meta.plannedReason ? { plannedReason: meta.plannedReason } : {}),
		source: metaCtx.source,
		page: metaCtx.page,
		...(metaCtx.viaShell ? { viaShell: true } : {})
	};
}

function collectHubPageRefs(
	pageObj: Record<string, unknown>,
	page: string,
	source: string,
	contracts: Record<string, unknown>
): DeclaredFactoryRef[] {
	const factories: DeclaredFactoryRef[] = [];
	for (const section of ['own', 'all', 'via'] as const) {
		const bucket = pageObj[section];
		if (!isRecord(bucket)) continue;
		const metaCtx = { page, source, viaShell: section !== 'own' };
		for (const name of toStringList(bucket.a)) {
			factories.push(buildHubFactoryRef(name, 'a', metaCtx, contracts));
		}
		for (const name of toStringList(bucket.s)) {
			factories.push(buildHubFactoryRef(name, 's', metaCtx, contracts));
		}
	}
	return factories;
}

function standaloneSide(name: string): DeclaredFactoryRef['side'] {
	if (name.endsWith('ServerFactory')) return 'server';
	if (/^(?:Build|Design|Plan|Test)Factory$/.test(name)) return 'host';
	return 'client';
}

function collectStandaloneRefs(
	contracts: Record<string, unknown>,
	usedOnPages: Set<string>,
	source: string
): DeclaredFactoryRef[] {
	const refs: DeclaredFactoryRef[] = [];
	for (const name of Object.keys(contracts)) {
		if (!name.endsWith('Factory') || usedOnPages.has(name)) continue;
		const meta = contractMeta(contracts, name);
		const side = standaloneSide(name);
		refs.push({
			name,
			side,
			group: side === 'server' ? 'server' : 'shared',
			planned: Boolean(meta.plannedReason),
			...(meta.plannedReason ? { plannedReason: meta.plannedReason } : {}),
			source
		});
	}
	return refs;
}

/** Parses Hub design sheets (hubContracts.json) into per-page factory declarations and standalone refs. */
export function parseHubContractsJson(
	raw: unknown,
	source: string
): {
	pages: PageDesignDeclaration[];
	standaloneFactories: DeclaredFactoryRef[];
} {
	if (!isRecord(raw) || !isRecord(raw.pages)) return { pages: [], standaloneFactories: [] };
	const contracts = isRecord(raw.contracts) ? raw.contracts : {};
	const pages: PageDesignDeclaration[] = [];
	const usedOnPages = new Set<string>();
	for (const [route, pageObj] of Object.entries(raw.pages)) {
		if (!isRecord(pageObj)) continue;
		const page = normalizePageKey(route);
		const factories = collectHubPageRefs(pageObj, page, source, contracts);
		for (const ref of factories) usedOnPages.add(ref.name);
		pages.push({ page, source, factories, components: [], dataParts: [] });
	}
	return { pages, standaloneFactories: collectStandaloneRefs(contracts, usedOnPages, source) };
}

function sheetName(raw: Record<string, unknown>, source: string): string {
	if (typeof raw.name === 'string') return raw.name;
	if (typeof raw.id === 'string') return raw.id;
	return source;
}

function parseSheetComponents(items: unknown): DeclaredComponentInfo[] {
	if (!Array.isArray(items)) return [];
	return items.filter(isRecord).map((comp) => ({
		name: String(comp.name ?? ''),
		props: toStringList(comp.props),
		factoryRefs: extractFactoryNames(
			[...toStringList(comp.factories), ...toStringList(comp.factoryRefs)].join(' ')
		),
		dataParts: toStringList(comp.dataParts)
	}));
}

function parseComponentSheet(
	raw: Record<string, unknown>,
	rawName: string,
	page: string,
	source: string
): { pages: PageDesignDeclaration[]; componentProps: Map<string, string[]> } {
	const props = toStringList(raw.props);
	const componentProps = new Map<string, string[]>([[rawName, props]]);
	const factories = parseGroupedFactoryMap(
		raw.factoriesUsed ?? raw['Factories used'] ?? raw.factories,
		{ source, page }
	);
	return {
		pages: [
			{
				page,
				source,
				factories: [],
				components: [
					{ name: rawName, props, factoryRefs: factories.map((f) => f.name), dataParts: [] }
				],
				dataParts: []
			}
		],
		componentProps
	};
}

function parsePageSheet(
	raw: Record<string, unknown>,
	rawName: string,
	page: string,
	source: string
): PageDesignDeclaration[] {
	const factories = parseGroupedFactoryMap(
		raw.factoriesUsed ?? raw['Factories used'] ?? raw.factories,
		{ source, page }
	);
	const components = parseSheetComponents(raw.components);
	return factories.length || components.length
		? [{ page, source, factories, components, dataParts: [] }]
		: [];
}

/** Parses a generic design sheet JSON (page or component design sheet). */
export function parseDesignSheetJson(
	raw: unknown,
	source: string
): {
	pages: PageDesignDeclaration[];
	componentProps: Map<string, string[]>;
} {
	const componentProps = new Map<string, string[]>();
	if (!isRecord(raw)) return { pages: [], componentProps };
	if (isRecord(raw.pages) && isRecord(raw.contracts)) {
		return { pages: parseHubContractsJson(raw, source).pages, componentProps };
	}
	if (isRecord(raw.plans) && isRecord(raw.design)) {
		return { pages: parsePrototypeBundleJson(raw, source), componentProps };
	}
	const rawName = sheetName(raw, source);
	const page = normalizePageKey(rawName);
	const rawKind = typeof raw.kind === 'string' ? raw.kind.toLowerCase() : '';
	if (rawKind === 'component' || source.includes('/components/')) {
		return parseComponentSheet(raw, rawName, page, source);
	}
	return { pages: parsePageSheet(raw, rawName, page, source), componentProps };
}
