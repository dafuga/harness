// service.factoryreferencecheckfactory-parse-design-sources (service): Parse raw prototype HTML/JSON snapshots, hubContracts.json, and design sheets into normalized page declarations, grouped factory refs (shared/platform/server), planned markers, component props, and data-part labels.
type Rec = Record<string, unknown>;
type FactorySide = 'client' | 'server' | 'shared' | 'host';
type FactoryGroupKind = 'shared' | 'platform' | 'server';
interface DeclaredFactoryRef {
	name: string;
	side: FactorySide;
	group: FactoryGroupKind;
	platform?: string;
	planned: boolean;
	plannedReason?: string;
	source: string;
	page?: string;
	viaShell?: boolean;
	inputs?: string[];
	outputs?: string[];
	modules?: string[];
}
interface DeclaredComponentInfo {
	name: string;
	props: string[];
	factoryRefs: string[];
	dataParts: string[];
}
interface PageDesignDeclaration {
	page: string;
	source: string;
	factories: DeclaredFactoryRef[];
	components: DeclaredComponentInfo[];
	dataParts: string[];
}

const PLANNED_PATTERN =
	/\b(?:planned|not\s+in\s+repo(?:\s+yet)?|not\s+built(?:\s+yet)?|tbd|todo)\b/i;
const FACTORY_NAME_PATTERN = /\b([A-Z][A-Za-z0-9]*Factory)\b/g;
const JSON_SCRIPT_RE = /<script\b[^>]*type=["']application\/json["'][^>]*>([\s\S]*?)<\/script>/gi;
const DATA_PART_RE = /\bdata-part=["']([^"']+)["']/gi;
const DATA_M_RE = /\bdata-m=["']([^"']+)["']/gi;
const TAG_STRIP_RE = /<[^>]+>/g;
const FACTORIES_USED_RE = /factories\s+used\b([\s\S]{0,4000})/i;
const PAGE_BLOCK_RE =
	/<(?:section|article|div)\b[^>]*\bdata-page=["']([^"']+)["'][^>]*>([\s\S]*?)(?=<(?:section|article|div)\b[^>]*\bdata-page=|$)/gi;
const COMP_BLOCK_RE =
	/<(?:section|article|div)\b[^>]*\bdata-part=["']([^"']+)["'][^>]*>([\s\S]*?)<\/(?:section|article|div)>/gi;
const GROUP_WORD_RE = /\b(shared|client|server|cloudflare|web|ios|android|desktop)\b/i;
const PLATFORM_ALIASES: Record<string, string> = {
	web: 'web',
	browser: 'web',
	ios: 'ios',
	iphone: 'ios',
	ipad: 'ios',
	android: 'android',
	desktop: 'desktop',
	mac: 'desktop',
	macos: 'desktop',
	electron: 'desktop'
};

function isRecord(v: unknown): v is Rec {
	return typeof v === 'object' && v !== null && !Array.isArray(v);
}
function toStringList(v: unknown): string[] {
	if (!Array.isArray(v)) return [];
	return v
		.map((item) => {
			if (typeof item === 'string') return item.trim();
			if (item && typeof item === 'object' && 'name' in item && typeof item.name === 'string') {
				return item.name.trim();
			}
			return '';
		})
		.filter(Boolean);
}
function detectPlanned(text?: string, flag?: unknown, status?: unknown): string | undefined {
	if (flag === true) return 'marked planned';
	if (typeof status === 'string' && PLANNED_PATTERN.test(status)) return status.trim();
	if (typeof text === 'string' && PLANNED_PATTERN.test(text)) {
		const m = text.match(/planned(?:\s*\/\s*not\s+in\s+repo(?:\s+yet)?)?|not\s+in\s+repo(?:\s+yet)?/i);
		return m?.[0] ?? 'marked planned';
	}
	return undefined;
}
function extractFactoryNames(text: string): string[] {
	const found = new Set<string>();
	for (const m of text.matchAll(FACTORY_NAME_PATTERN)) if (m[1]) found.add(m[1]);
	return [...found];
}
function classifyGroup(label: string): { side: FactorySide; group: FactoryGroupKind; platform?: string } {
	const lower = label.trim().toLowerCase();
	if (/\b(?:server|cloudflare|worker|backend|api)\b/.test(lower)) return { side: 'server', group: 'server' };
	for (const [alias, canonical] of Object.entries(PLATFORM_ALIASES)) {
		if (new RegExp(`\\b${alias}\\b`).test(lower)) return { side: 'client', group: 'platform', platform: canonical };
	}
	if (/\bshared\b/.test(lower)) return { side: 'shared', group: 'shared' };
	return { side: 'client', group: 'shared' };
}
function normalizePageKey(raw: string): string {
	const s = raw
		.trim()
		.toLowerCase()
		.replace(/\.svelte$/, '')
		.replace(/\.html$/, '')
		.replace(/^hub[.-]/, '')
		.replace(/^hub(?=[a-z])/, '')
		.replace(/page$/, '')
		.replace(/desktop$|phone$|tablet$|mac$/, '')
		.replace(/[^a-z0-9]/g, '');
	if (s === 'scheduled' || s === 'schedules') return 'reminders';
	if (s === 'signin') return 'signin';
	if (s === 'hubroot') return 'home';
	return s;
}
function safeJson(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return undefined;
	}
}
interface RefSource {
	source: string;
	page?: string;
}
type GroupClass = ReturnType<typeof classifyGroup>;
function records(v: unknown): Rec[] {
	return Array.isArray(v) ? v.filter(isRecord) : [];
}
function plannedFields(pr: string | undefined): { planned: boolean; plannedReason?: string } {
	return { planned: Boolean(pr), ...(pr ? { plannedReason: pr } : {}) };
}
function baseRef(name: string, c: GroupClass, pr: string | undefined, ctx: RefSource): DeclaredFactoryRef {
	return {
		name,
		side: c.side,
		group: c.group,
		...(c.platform ? { platform: c.platform } : {}),
		...plannedFields(pr),
		source: ctx.source,
		...(ctx.page ? { page: ctx.page } : {})
	};
}
function entryGroupLabel(entry: Rec, groupLabel: string): string {
	if (typeof entry.platform === 'string') return entry.platform;
	return typeof entry.side === 'string' ? entry.side : groupLabel;
}
function portLists(entry: Rec): Pick<DeclaredFactoryRef, 'inputs' | 'outputs' | 'modules'> {
	return {
		...(Array.isArray(entry.inputs) ? { inputs: toStringList(entry.inputs) } : {}),
		...(Array.isArray(entry.outputs) ? { outputs: toStringList(entry.outputs) } : {}),
		...(Array.isArray(entry.modules) ? { modules: toStringList(entry.modules) } : {})
	};
}
function joinStrings(values: unknown[]): string {
	return values.filter((v): v is string => typeof v === 'string').join(' ');
}
function parseRecordEntry(entry: Rec, groupLabel: string, ctx: RefSource): DeclaredFactoryRef[] {
	const rawName = typeof entry.name === 'string' ? entry.name : entry.factory;
	if (typeof rawName !== 'string' || !/Factory$/.test(rawName.trim())) return [];
	const c = classifyGroup(entryGroupLabel(entry, groupLabel));
	const note = joinStrings([entry.note, entry.reason, entry.description, entry.summary]);
	const pr = detectPlanned(note, entry.planned, entry.status);
	return [{ ...baseRef(rawName.trim(), c, pr, ctx), ...portLists(entry) }];
}
function parseEntry(entry: unknown, groupLabel: string, ctx: RefSource): DeclaredFactoryRef[] {
	if (isRecord(entry)) return parseRecordEntry(entry, groupLabel, ctx);
	if (typeof entry !== 'string') return [];
	const c = classifyGroup(groupLabel);
	const pr = detectPlanned(entry);
	return extractFactoryNames(entry).map((name) => baseRef(name, c, pr, ctx));
}
function parseGrouped(raw: unknown, ctx: { source: string; page?: string }, def = 'shared'): DeclaredFactoryRef[] {
	if (Array.isArray(raw)) return raw.flatMap((e) => parseEntry(e, def, ctx));
	if (!isRecord(raw)) return [];
	const refs: DeclaredFactoryRef[] = [];
	for (const [k, v] of Object.entries(raw)) {
		const lower = k.toLowerCase();
		if (lower === 'platforms' || lower === 'perplatform' || lower === 'per-platform') {
			refs.push(...parseGrouped(v, ctx, 'platform'));
		} else if (isRecord(v) && !('name' in v) && !('factory' in v)) {
			refs.push(...parseGrouped(v, ctx, `${def} ${k}`));
		} else if (Array.isArray(v)) {
			refs.push(...v.flatMap((item) => parseEntry(item, k, ctx)));
		} else {
			refs.push(...parseEntry(v, k, ctx));
		}
	}
	return refs;
}
function collectDataParts(html: string): string[] {
	const parts = new Set<string>();
	for (const m of html.matchAll(DATA_PART_RE)) parts.add(m[1].trim());
	for (const m of html.matchAll(DATA_M_RE)) {
		for (const t of m[1].split(/\s+/)) if (t.trim()) parts.add(t.trim());
	}
	return [...parts];
}
function parseFactoriesUsedText(html: string, source: string, page?: string): DeclaredFactoryRef[] {
	const block = html.match(FACTORIES_USED_RE);
	if (!block) return [];
	const lines = block[1]
		.replace(/<\/(?:li|p|tr|div|h[1-6]|dt|dd)>/gi, '\n')
		.replace(/<br\s*\/?>/gi, '\n')
		.replace(TAG_STRIP_RE, ' ')
		.split('\n')
		.map((l) => l.trim())
		.filter(Boolean);
	let cur = 'shared';
	const refs: DeclaredFactoryRef[] = [];
	for (const line of lines) {
		const names = extractFactoryNames(line);
		if (!names.length && GROUP_WORD_RE.test(line)) {
			cur = line;
			continue;
		}
		if (!names.length) continue;
		const ci = line.indexOf(':');
		const lg = ci > 0 && GROUP_WORD_RE.test(line.slice(0, ci)) ? line.slice(0, ci) : cur;
		refs.push(...parseEntry(line, lg, { source, page }));
	}
	return refs;
}
function parseHtmlComponents(html: string): DeclaredComponentInfo[] {
	const found: DeclaredComponentInfo[] = [];
	for (const m of html.matchAll(COMP_BLOCK_RE)) {
		const name = m[1].trim();
		if (/Page$/.test(name)) continue;
		const pm = m[0].match(/\bdata-props=["']([^"']+)["']/i);
		const props = pm ? pm[1].split(',').map((p) => p.trim()).filter(Boolean) : [];
		found.push({
			name,
			props,
			factoryRefs: extractFactoryNames(m[2].replace(TAG_STRIP_RE, ' ')),
			dataParts: collectDataParts(m[2])
		});
	}
	return found;
}
function parseSheetComponents(items: unknown): DeclaredComponentInfo[] {
	if (!Array.isArray(items)) return [];
	return items.filter(isRecord).map((comp) => ({
		name: String(comp.name ?? ''),
		props: toStringList(comp.props),
		factoryRefs: extractFactoryNames([...toStringList(comp.factories), ...toStringList(comp.factoryRefs)].join(' ')),
		dataParts: toStringList(comp.dataParts)
	}));
}
function groupedFactories(val: Rec, ctx: RefSource): DeclaredFactoryRef[] {
	return parseGrouped(val.factoriesUsed ?? val['Factories used'] ?? val.factories, ctx);
}
function jsonScriptPages(payload: Rec, source: string): PageDesignDeclaration[] {
	if (!isRecord(payload.pages)) return [];
	const pages: PageDesignDeclaration[] = [];
	for (const [key, val] of Object.entries(payload.pages)) {
		if (!isRecord(val)) continue;
		const page = normalizePageKey(key);
		pages.push({ page, source, factories: groupedFactories(val, { source, page }), components: parseSheetComponents(val.components), dataParts: toStringList(val.dataParts) });
	}
	return pages;
}
function jsonScriptProps(payload: Rec, componentProps: Record<string, string[]>): void {
	if (!isRecord(payload.components)) return;
	for (const [n, v] of Object.entries(payload.components)) {
		if (isRecord(v)) componentProps[n] = toStringList(v.props);
	}
}
function textPage(html: string, source: string, page?: string): PageDesignDeclaration | undefined {
	const factories = parseFactoriesUsedText(html, source, page);
	const components = parseHtmlComponents(html);
	if (!factories.length && !components.length) return undefined;
	return { page: page ?? 'prototype', source, factories, components, dataParts: collectDataParts(html) };
}
function parseHtml(html: string, source: string) {
	const pages: PageDesignDeclaration[] = [];
	const componentProps: Record<string, string[]> = {};
	for (const script of html.matchAll(JSON_SCRIPT_RE)) {
		const payload = safeJson(script[1]);
		if (!isRecord(payload)) continue;
		pages.push(...jsonScriptPages(payload, source));
		jsonScriptProps(payload, componentProps);
	}
	for (const b of html.matchAll(PAGE_BLOCK_RE)) {
		const block = textPage(b[2], source, normalizePageKey(b[1]));
		if (block) pages.push(block);
	}
	const whole = pages.length ? undefined : textPage(html, source);
	if (whole) pages.push(whole);
	return { pages, componentProps };
}
function bundlePart(item: unknown, side: 'client' | 'server', page: string, source: string): DeclaredFactoryRef | undefined {
	if (!isRecord(item) || typeof item.name !== 'string') return undefined;
	const text = joinStrings([item.responsibility, item.recommendation, item.inputs, item.outputs]);
	const pr = detectPlanned(text, item.planned, item.status);
	return { name: item.name.trim(), side, group: side === 'server' ? 'server' : 'shared', ...plannedFields(pr), source, page };
}
function bundleParts(list: unknown, side: 'client' | 'server', page: string, source: string): DeclaredFactoryRef[] {
	return (Array.isArray(list) ? list : []).flatMap((i) => {
		const r = bundlePart(i, side, page, source);
		return r ? [r] : [];
	});
}
function bundleComponents(list: unknown): DeclaredComponentInfo[] {
	return records(list).map((comp) => ({
		name: String(comp.name ?? ''),
		props: toStringList(comp.props),
		factoryRefs: extractFactoryNames(joinStrings([comp.inputs, comp.outputs, comp.reads, comp.writes, ...toStringList(comp.sources)])),
		dataParts: []
	}));
}
function parseBundle(raw: unknown, source: string): PageDesignDeclaration[] {
	if (!isRecord(raw) || !isRecord(raw.plans)) return [];
	const pages: PageDesignDeclaration[] = [];
	for (const [pageId, planObj] of Object.entries(raw.plans)) {
		if (!isRecord(planObj)) continue;
		const page = normalizePageKey(pageId);
		const factories = [...bundleParts(planObj.app, 'client', page, source), ...bundleParts(planObj.server, 'server', page, source)];
		pages.push({ page, source, factories, components: bundleComponents(planObj.components), dataParts: [] });
	}
	return pages;
}
const HUB_KINDS = [
	['a', 'client', 'shared'],
	['s', 'server', 'server']
] as const;
function contractPlanned(contracts: Rec, name: string): string | undefined {
	const c = contracts[name];
	if (!isRecord(c)) return undefined;
	return detectPlanned(typeof c.description === 'string' ? c.description : '', c.planned, c.status);
}
interface HubPageContext {
	page: string;
	source: string;
	contracts: Rec;
	used: Set<string>;
}
function hubBucketRefs(bucket: Rec, viaShell: boolean, ctx: HubPageContext): DeclaredFactoryRef[] {
	const refs: DeclaredFactoryRef[] = [];
	for (const [k, side, group] of HUB_KINDS) {
		for (const name of toStringList(bucket[k])) {
			ctx.used.add(name);
			const pr = contractPlanned(ctx.contracts, name);
			refs.push({ name, side, group, ...plannedFields(pr), source: ctx.source, page: ctx.page, ...(viaShell ? { viaShell: true } : {}) });
		}
	}
	return refs;
}
function hubPageRefs(pageObj: Rec, ctx: HubPageContext): DeclaredFactoryRef[] {
	const refs: DeclaredFactoryRef[] = [];
	for (const section of ['own', 'all', 'via'] as const) {
		const bucket = pageObj[section];
		if (isRecord(bucket)) refs.push(...hubBucketRefs(bucket, section !== 'own', ctx));
	}
	return refs;
}
const HOST_FACTORY_RE = /^(?:(?:Factory|UI)?(?:Build|Plan)|(?:UI)?Design|Test|Prototype|FactoryReferenceCheck)Factory$/;
function standaloneSide(name: string): FactorySide {
	if (name.endsWith('ServerFactory')) return 'server';
	return HOST_FACTORY_RE.test(name) ? 'host' : 'client';
}
function standaloneRefs(contracts: Rec, used: Set<string>, source: string): DeclaredFactoryRef[] {
	const refs: DeclaredFactoryRef[] = [];
	for (const name of Object.keys(contracts)) {
		if (!name.endsWith('Factory') || used.has(name)) continue;
		const side = standaloneSide(name);
		refs.push({ name, side, group: side === 'server' ? 'server' : 'shared', ...plannedFields(contractPlanned(contracts, name)), source });
	}
	return refs;
}
function parseHubContracts(raw: unknown, source: string) {
	if (!isRecord(raw) || !isRecord(raw.pages)) return { pages: [] as PageDesignDeclaration[], standaloneFactories: [] as DeclaredFactoryRef[] };
	const contracts = isRecord(raw.contracts) ? raw.contracts : {};
	const pages: PageDesignDeclaration[] = [];
	const used = new Set<string>();
	for (const [route, pageObj] of Object.entries(raw.pages)) {
		if (!isRecord(pageObj)) continue;
		const page = normalizePageKey(route);
		pages.push({ page, source, factories: hubPageRefs(pageObj, { page, source, contracts, used }), components: [], dataParts: [] });
	}
	return { pages, standaloneFactories: standaloneRefs(contracts, used, source) };
}
function sheetName(raw: Rec, source: string): string {
	if (typeof raw.name === 'string') return raw.name;
	return typeof raw.id === 'string' ? raw.id : source;
}
function isComponentSheet(raw: Rec, source: string): boolean {
	const rawKind = typeof raw.kind === 'string' ? raw.kind.toLowerCase() : '';
	return rawKind === 'component' || source.includes('/components/');
}
function componentSheet(raw: Rec, rawName: string, at: Required<RefSource>, factories: DeclaredFactoryRef[]) {
	const props = toStringList(raw.props);
	const componentProps: Record<string, string[]> = {};
	componentProps[rawName] = props;
	const components = [{ name: rawName, props, factoryRefs: factories.map((f) => f.name), dataParts: [] }];
	return { pages: [{ page: at.page, source: at.source, factories: [], components, dataParts: [] }], componentProps };
}
function parseSheet(raw: unknown, source: string): { pages: PageDesignDeclaration[]; componentProps: Record<string, string[]> } {
	const componentProps: Record<string, string[]> = {};
	if (!isRecord(raw)) return { pages: [], componentProps };
	if (isRecord(raw.pages) && isRecord(raw.contracts)) return { pages: parseHubContracts(raw, source).pages, componentProps };
	if (isRecord(raw.plans) && isRecord(raw.design)) return { pages: parseBundle(raw, source), componentProps };
	const rawName = sheetName(raw, source);
	const page = normalizePageKey(rawName);
	const factories = groupedFactories(raw, { source, page });
	if (isComponentSheet(raw, source)) return componentSheet(raw, rawName, { source, page }, factories);
	const components = parseSheetComponents(raw.components);
	return { pages: factories.length || components.length ? [{ page, source, factories, components, dataParts: [] }] : [], componentProps };
}
interface ParsedSpec {
	sources: string[];
	pages: PageDesignDeclaration[];
	standaloneFactories: DeclaredFactoryRef[];
	componentProps: Record<string, string[]>;
}
function addSource(spec: ParsedSpec, src: string, pages: PageDesignDeclaration[], props?: Record<string, string[]>): void {
	spec.sources.push(src);
	spec.pages.push(...pages);
	if (props) Object.assign(spec.componentProps, props);
}
function parsePrototypeFile(f: Rec): { pages: PageDesignDeclaration[]; componentProps?: Record<string, string[]> } {
	const src = String(f.source ?? '');
	const content = String(f.content ?? '');
	if (f.kind !== 'json') return parseHtml(content, src);
	const raw = safeJson(content);
	const bundle = parseBundle(raw, src);
	return bundle.length ? { pages: bundle } : parseSheet(raw, src);
}
function addHubContracts(spec: ParsedSpec, hc: unknown): void {
	if (!isRecord(hc)) return;
	const source = String(hc.source ?? '');
	const parsed = parseHubContracts(safeJson(String(hc.content ?? '')), source);
	spec.standaloneFactories.push(...parsed.standaloneFactories);
	addSource(spec, source, parsed.pages);
}
function addDesignSheets(spec: ParsedSpec, list: unknown): void {
	for (const f of records(list)) {
		const source = String(f.source ?? '');
		const s = parseSheet(safeJson(String(f.content ?? '')), source);
		if (s.pages.length || Object.keys(s.componentProps).length) addSource(spec, source, s.pages, s.componentProps);
	}
}

export async function executeParseDesignSources(input: Record<string, unknown>): Promise<Record<string, unknown>> {
	if (input['design-sources'] === undefined) {
		throw Object.assign(new Error('missing input design-sources'), { code: 'INVALID_SNAPSHOT' });
	}
	const ds = isRecord(input['design-sources']) ? input['design-sources'] : {};
	const spec: ParsedSpec = { sources: [], pages: [], standaloneFactories: [], componentProps: {} };
	for (const f of records(ds.prototypeFiles)) {
		const parsed = parsePrototypeFile(f);
		addSource(spec, String(f.source ?? ''), parsed.pages, parsed.componentProps);
	}
	addHubContracts(spec, ds.hubContracts);
	addDesignSheets(spec, ds.designSheets);
	return { 'parsed-spec': spec };
}
