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
function parseEntry(entry: unknown, groupLabel: string, ctx: { source: string; page?: string }): DeclaredFactoryRef[] {
	if (isRecord(entry)) {
		const rawName = typeof entry.name === 'string' ? entry.name : entry.factory;
		if (typeof rawName !== 'string' || !/Factory$/.test(rawName.trim())) return [];
		const gl =
			typeof entry.platform === 'string'
				? entry.platform
				: typeof entry.side === 'string'
					? entry.side
					: groupLabel;
		const c = classifyGroup(gl);
		const note = [entry.note, entry.reason, entry.description, entry.summary]
			.filter((v): v is string => typeof v === 'string')
			.join(' ');
		const pr = detectPlanned(note, entry.planned, entry.status);
		return [
			{
				name: rawName.trim(),
				side: c.side,
				group: c.group,
				...(c.platform ? { platform: c.platform } : {}),
				planned: Boolean(pr),
				...(pr ? { plannedReason: pr } : {}),
				source: ctx.source,
				...(ctx.page ? { page: ctx.page } : {}),
				...(Array.isArray(entry.inputs) ? { inputs: toStringList(entry.inputs) } : {}),
				...(Array.isArray(entry.outputs) ? { outputs: toStringList(entry.outputs) } : {}),
				...(Array.isArray(entry.modules) ? { modules: toStringList(entry.modules) } : {})
			}
		];
	}
	if (typeof entry !== 'string') return [];
	const c = classifyGroup(groupLabel);
	const pr = detectPlanned(entry);
	return extractFactoryNames(entry).map((name) => ({
		name,
		side: c.side,
		group: c.group,
		...(c.platform ? { platform: c.platform } : {}),
		planned: Boolean(pr),
		...(pr ? { plannedReason: pr } : {}),
		source: ctx.source,
		...(ctx.page ? { page: ctx.page } : {})
	}));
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
function parseHtml(html: string, source: string) {
	const pages: PageDesignDeclaration[] = [];
	const componentProps: Record<string, string[]> = {};
	for (const script of html.matchAll(JSON_SCRIPT_RE)) {
		const payload = safeJson(script[1]);
		if (!isRecord(payload)) continue;
		if (isRecord(payload.pages)) {
			for (const [key, val] of Object.entries(payload.pages)) {
				if (!isRecord(val)) continue;
				const page = normalizePageKey(key);
				pages.push({
					page,
					source,
					factories: parseGrouped(val.factoriesUsed ?? val['Factories used'] ?? val.factories, { source, page }),
					components: parseSheetComponents(val.components),
					dataParts: toStringList(val.dataParts)
				});
			}
		}
		if (isRecord(payload.components)) {
			for (const [n, v] of Object.entries(payload.components)) {
				if (isRecord(v)) componentProps[n] = toStringList(v.props);
			}
		}
	}
	for (const b of html.matchAll(PAGE_BLOCK_RE)) {
		const page = normalizePageKey(b[1]);
		const factories = parseFactoriesUsedText(b[2], source, page);
		const components = parseHtmlComponents(b[2]);
		if (factories.length || components.length) {
			pages.push({ page, source, factories, components, dataParts: collectDataParts(b[2]) });
		}
	}
	if (!pages.length) {
		const factories = parseFactoriesUsedText(html, source);
		const components = parseHtmlComponents(html);
		if (factories.length || components.length) {
			pages.push({ page: 'prototype', source, factories, components, dataParts: collectDataParts(html) });
		}
	}
	return { pages, componentProps };
}
function parseBundle(raw: unknown, source: string): PageDesignDeclaration[] {
	if (!isRecord(raw) || !isRecord(raw.plans)) return [];
	const pages: PageDesignDeclaration[] = [];
	const makePart = (item: unknown, side: 'client' | 'server', page: string): DeclaredFactoryRef | undefined => {
		if (!isRecord(item) || typeof item.name !== 'string') return undefined;
		const text = [item.responsibility, item.recommendation, item.inputs, item.outputs]
			.filter((v): v is string => typeof v === 'string')
			.join(' ');
		const pr = detectPlanned(text, item.planned, item.status);
		return {
			name: item.name.trim(),
			side,
			group: side === 'server' ? 'server' : 'shared',
			planned: Boolean(pr),
			...(pr ? { plannedReason: pr } : {}),
			source,
			page
		};
	};
	for (const [pageId, planObj] of Object.entries(raw.plans)) {
		if (!isRecord(planObj)) continue;
		const page = normalizePageKey(pageId);
		const app = (Array.isArray(planObj.app) ? planObj.app : []).flatMap((i) => {
			const r = makePart(i, 'client', page);
			return r ? [r] : [];
		});
		const server = (Array.isArray(planObj.server) ? planObj.server : []).flatMap((i) => {
			const r = makePart(i, 'server', page);
			return r ? [r] : [];
		});
		const comps: DeclaredComponentInfo[] = (Array.isArray(planObj.components) ? planObj.components : [])
			.filter(isRecord)
			.map((comp) => ({
				name: String(comp.name ?? ''),
				props: toStringList(comp.props),
				factoryRefs: extractFactoryNames(
					[comp.inputs, comp.outputs, comp.reads, comp.writes, ...toStringList(comp.sources)]
						.filter((v): v is string => typeof v === 'string')
						.join(' ')
				),
				dataParts: []
			}));
		pages.push({ page, source, factories: [...app, ...server], components: comps, dataParts: [] });
	}
	return pages;
}
function parseHubContracts(raw: unknown, source: string) {
	if (!isRecord(raw) || !isRecord(raw.pages)) return { pages: [] as PageDesignDeclaration[], standaloneFactories: [] as DeclaredFactoryRef[] };
	const contracts = isRecord(raw.contracts) ? raw.contracts : {};
	const plannedFor = (name: string): string | undefined => {
		const c = contracts[name];
		if (!isRecord(c)) return undefined;
		return detectPlanned(typeof c.description === 'string' ? c.description : '', c.planned, c.status);
	};
	const pages: PageDesignDeclaration[] = [];
	const used = new Set<string>();
	for (const [route, pageObj] of Object.entries(raw.pages)) {
		if (!isRecord(pageObj)) continue;
		const page = normalizePageKey(route);
		const factories: DeclaredFactoryRef[] = [];
		for (const section of ['own', 'all', 'via'] as const) {
			const bucket = pageObj[section];
			if (!isRecord(bucket)) continue;
			for (const [k, side, group] of [
				['a', 'client', 'shared'],
				['s', 'server', 'server']
			] as const) {
				for (const name of toStringList(bucket[k])) {
					used.add(name);
					const pr = plannedFor(name);
					factories.push({
						name,
						side,
						group,
						planned: Boolean(pr),
						...(pr ? { plannedReason: pr } : {}),
						source,
						page,
						...(section !== 'own' ? { viaShell: true } : {})
					});
				}
			}
		}
		pages.push({ page, source, factories, components: [], dataParts: [] });
	}
	const standaloneFactories: DeclaredFactoryRef[] = [];
	for (const name of Object.keys(contracts)) {
		if (!name.endsWith('Factory') || used.has(name)) continue;
		const pr = plannedFor(name);
		const side: FactorySide = name.endsWith('ServerFactory')
			? 'server'
			: /^(?:(?:Factory|UI)?(?:Build|Plan)|(?:UI)?Design|Test|Prototype|FactoryReferenceCheck)Factory$/.test(name)
				? 'host'
				: 'client';
		standaloneFactories.push({
			name,
			side,
			group: side === 'server' ? 'server' : 'shared',
			planned: Boolean(pr),
			...(pr ? { plannedReason: pr } : {}),
			source
		});
	}
	return { pages, standaloneFactories };
}
function parseSheet(raw: unknown, source: string) {
	const componentProps: Record<string, string[]> = {};
	if (!isRecord(raw)) return { pages: [] as PageDesignDeclaration[], componentProps };
	if (isRecord(raw.pages) && isRecord(raw.contracts)) {
		return { pages: parseHubContracts(raw, source).pages, componentProps };
	}
	if (isRecord(raw.plans) && isRecord(raw.design)) {
		return { pages: parseBundle(raw, source), componentProps };
	}
	const rawName = typeof raw.name === 'string' ? raw.name : typeof raw.id === 'string' ? raw.id : source;
	const page = normalizePageKey(rawName);
	const factories = parseGrouped(raw.factoriesUsed ?? raw['Factories used'] ?? raw.factories, { source, page });
	const rawKind = typeof raw.kind === 'string' ? raw.kind.toLowerCase() : '';
	if (rawKind === 'component' || source.includes('/components/')) {
		const props = toStringList(raw.props);
		componentProps[rawName] = props;
		return {
			pages: [
				{
					page,
					source,
					factories: [],
					components: [{ name: rawName, props, factoryRefs: factories.map((f) => f.name), dataParts: [] }],
					dataParts: []
				}
			],
			componentProps
		};
	}
	const components = parseSheetComponents(raw.components);
	return {
		pages: factories.length || components.length ? [{ page, source, factories, components, dataParts: [] }] : [],
		componentProps
	};
}

export async function executeParseDesignSources(input: Record<string, unknown>): Promise<Record<string, unknown>> {
	if (input['design-sources'] === undefined) {
		throw Object.assign(new Error('missing input design-sources'), { code: 'INVALID_SNAPSHOT' });
	}
	const ds = isRecord(input['design-sources']) ? input['design-sources'] : {};
	const sources: string[] = [];
	const pages: PageDesignDeclaration[] = [];
	const standaloneFactories: DeclaredFactoryRef[] = [];
	const componentProps: Record<string, string[]> = {};
	const push = (src: string, p: PageDesignDeclaration[], props?: Record<string, string[]>) => {
		sources.push(src);
		pages.push(...p);
		if (props) Object.assign(componentProps, props);
	};
	for (const f of Array.isArray(ds.prototypeFiles) ? ds.prototypeFiles.filter(isRecord) : []) {
		const src = String(f.source ?? '');
		const content = String(f.content ?? '');
		if (f.kind === 'json') {
			const raw = safeJson(content);
			const b = parseBundle(raw, src);
			if (b.length) push(src, b);
			else {
				const s = parseSheet(raw, src);
				push(src, s.pages, s.componentProps);
			}
		} else {
			const h = parseHtml(content, src);
			push(src, h.pages, h.componentProps);
		}
	}
	if (isRecord(ds.hubContracts)) {
		const hc = parseHubContracts(safeJson(String(ds.hubContracts.content ?? '')), String(ds.hubContracts.source ?? ''));
		standaloneFactories.push(...hc.standaloneFactories);
		push(String(ds.hubContracts.source ?? ''), hc.pages);
	}
	for (const f of Array.isArray(ds.designSheets) ? ds.designSheets.filter(isRecord) : []) {
		const s = parseSheet(safeJson(String(f.content ?? '')), String(f.source ?? ''));
		if (s.pages.length || Object.keys(s.componentProps).length) push(String(f.source ?? ''), s.pages, s.componentProps);
	}
	return { 'parsed-spec': { sources, pages, standaloneFactories, componentProps } };
}
