// service.factoryreferencecheckfactory-apply-rules (service): Build repository wiring state from snapshot texts and apply factory-level rules: missing or unbuilt factories (warning when marked planned / not in repo yet), client/server side placement (including API relay routes and Worker dispatch), platform adapter matching, and declared modules/inputs/outputs.
type Rec = Record<string, unknown>;
interface RepoFactoryInfo {
	name: string;
	hasDesignJson: boolean;
	hasSourceFile: boolean;
	built: boolean;
	placements: string[];
	side: 'client' | 'server' | 'mixed' | 'unknown';
	relaysApiRoute?: string;
	inputs: string[];
	outputs: string[];
	modules: string[];
	summary: string;
	planned: boolean;
	plannedReason?: string;
}
interface Finding {
	code: string;
	severity: 'error' | 'warning';
	factory?: string;
	page?: string;
	component?: string;
	source?: string;
	message: string;
}

const KNOWN_PLATFORMS = ['web', 'ios', 'android', 'desktop'];
const PLANNED_RE = /\b(?:planned|not\s+in\s+repo(?:\s+yet)?|not\s+built(?:\s+yet)?|tbd|todo)\b/i;
const API_RELAY_RE = /\b((?:GET|POST|PUT|PATCH|DELETE)\s+\/api\/[^\s.,;)]+)/i;
const IDENT_PORT_RE = /^[A-Za-z_][A-Za-z0-9._/-]*$/;
const VALUE_IMPORT_RE =
	/import\s+(?!type\b)((?:(?!\bimport\b)[^;])*?)\s+from\s+['"]([^'"]*[Ff]actory[^'"]*)['"]/g;
const DATA_PART_RE = /\bdata-part=["']([^"']+)["']/gi;
const CALL_OBJECT_RE = /\b([A-Z][A-Za-z0-9]*Factory)\s*\(\s*\{([\s\S]{0,400}?)\}/g;

function isRecord(v: unknown): v is Rec {
	return typeof v === 'object' && v !== null && !Array.isArray(v);
}
function toStringList(v: unknown): string[] {
	if (!Array.isArray(v)) return [];
	return v
		.map((item) => {
			if (typeof item === 'string') return item.trim();
			if (item && typeof item === 'object' && 'name' in item && typeof item.name === 'string') return item.name.trim();
			return '';
		})
		.filter(Boolean);
}
function detectPlanned(text?: string, flag?: unknown, status?: unknown): string | undefined {
	if (flag === true) return 'marked planned';
	if (typeof status === 'string' && PLANNED_RE.test(status)) return status.trim();
	if (typeof text === 'string' && PLANNED_RE.test(text)) {
		const m = text.match(/planned(?:\s*\/\s*not\s+in\s+repo(?:\s+yet)?)?|not\s+in\s+repo(?:\s+yet)?/i);
		return m?.[0] ?? 'marked planned';
	}
	return undefined;
}
function normPort(raw: string): string {
	return raw.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}
function normPage(raw: string): string {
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
function deriveSide(placements: string[], relay?: string): RepoFactoryInfo['side'] {
	const srv = placements.some((p) => p === 'server' || p.startsWith('host:'));
	const cli = placements.some((p) => p === 'client' || p === 'browser');
	if (relay && !cli) return 'server';
	if (srv && cli) return 'mixed';
	if (srv) return 'server';
	if (cli) return 'client';
	return relay ? 'server' : 'unknown';
}
function parseFactoryJson(name: string, text: string): RepoFactoryInfo {
	let parsed: Rec = {};
	try {
		const raw: unknown = JSON.parse(text);
		if (isRecord(raw)) parsed = raw;
	} catch {
		parsed = {};
	}
	const steps = Array.isArray(parsed.steps) ? parsed.steps.filter(isRecord) : [];
	const placements = [...new Set(steps.map((s) => (typeof s.placement === 'string' ? s.placement.trim() : '')).filter(Boolean))].sort();
	const summary = typeof parsed.summary === 'string' ? parsed.summary : '';
	const relay = summary.match(API_RELAY_RE)?.[1];
	const iface = isRecord(parsed.interface) ? parsed.interface : {};
	const pr = detectPlanned(summary, parsed.planned, parsed.status);
	return {
		name,
		hasDesignJson: true,
		hasSourceFile: false,
		built: false,
		placements,
		side: deriveSide(placements, relay),
		...(relay ? { relaysApiRoute: relay } : {}),
		inputs: toStringList(iface.inputs),
		outputs: toStringList(iface.outputs),
		modules: toStringList(parsed.modules),
		summary,
		planned: Boolean(pr),
		...(pr ? { plannedReason: pr } : {})
	};
}
function extractImports(source: string): string[] {
	const found = new Set<string>();
	for (const m of source.matchAll(VALUE_IMPORT_RE)) {
		const clause = m[1].trim();
		if (/^\{[\s\S]*\}$/.test(clause)) {
			const specs = clause.slice(1, -1).split(',').map((s) => s.trim()).filter(Boolean);
			if (specs.every((s) => s.startsWith('type '))) continue;
		}
		if (/\.types(?:\.ts)?$/.test(m[2])) continue;
		const stem = (m[2].split('/').pop()?.replace(/\.[a-z]+$/, '') ?? '').split('.')[0] ?? '';
		if (/Factory$/i.test(stem)) found.add(stem.charAt(0).toUpperCase() + stem.slice(1));
	}
	return [...found].sort();
}
function extractCalls(file: string, source: string) {
	const sites: Array<{ file: string; factory: string; passedKeys: string[] }> = [];
	for (const m of source.matchAll(CALL_OBJECT_RE)) {
		const keys = [...m[2].matchAll(/(?:^|,)\s*([A-Za-z_][A-Za-z0-9_]*)\s*(?::|,|$)/g)].map((k) => k[1]);
		if (keys.length) sites.push({ file, factory: m[1], passedKeys: [...new Set(keys)] });
	}
	return sites;
}
function buildRepoState(snap: Rec) {
	const factories: Record<string, RepoFactoryInfo> = {};
	const ensure = (name: string): RepoFactoryInfo => {
		if (!factories[name]) {
			factories[name] = {
				name,
				hasDesignJson: false,
				hasSourceFile: false,
				built: false,
				placements: [],
				side: 'unknown',
				inputs: [],
				outputs: [],
				modules: [],
				summary: '',
				planned: false
			};
		}
		return factories[name];
	};
	for (const f of Array.isArray(snap.factoryJsons) ? snap.factoryJsons.filter(isRecord) : []) {
		factories[String(f.name)] = parseFactoryJson(String(f.name), String(f.content ?? '{}'));
	}
	for (const n of toStringList(snap.builtFactories)) ensure(n).built = true;
	for (const n of toStringList(snap.sourceFactories)) ensure(n).hasSourceFile = true;
	const workerFactories = new Set<string>();
	const priorNames: Record<string, string> = {};
	const apiRoutes: Record<string, string[]> = {};
	const dispatch = typeof snap.dispatchText === 'string' ? snap.dispatchText : '';
	const hm = dispatch.match(/const\s+WORKER_HANDLERS[^=]*=\s*\{([\s\S]*?)\};/);
	if (hm) for (const m of hm[1].matchAll(/^\s*([A-Z][A-Za-z0-9]*Factory)\s*:/gm)) workerFactories.add(m[1]);
	const pm = dispatch.match(/const\s+priorNames[^=]*=\s*\{([\s\S]*?)\};/);
	if (pm) {
		for (const m of pm[1].matchAll(/([A-Z][A-Za-z0-9]*Factory)\s*:\s*['"]([A-Z][A-Za-z0-9]*Factory)['"]/g)) {
			priorNames[m[1]] = m[2];
			workerFactories.add(m[1]);
		}
	}
	for (const m of dispatch.matchAll(/bind\(\s*['"]([A-Z][A-Za-z0-9]*Factory)['"]\s*,\s*\[([\s\S]*?)\]/g)) {
		const routes = [...m[2].matchAll(/['"]([^'"]+)['"]/g)].map((r) => r[1]);
		apiRoutes[m[1]] = [...(apiRoutes[m[1]] ?? []), ...routes];
		workerFactories.add(m[1]);
	}
	const tracker = typeof snap.trackerText === 'string' ? snap.trackerText : '';
	for (const m of tracker.matchAll(/^\s*([A-Z][A-Za-z0-9]*Factory)\s*:/gm)) workerFactories.add(m[1]);
	for (const sf of Array.isArray(snap.nonTestSources) ? snap.nonTestSources.filter(isRecord) : []) {
		const file = String(sf.file ?? '');
		const stem = (file.split('/').pop()?.replace(/\.[a-z]+$/, '') ?? '').split('.')[0] ?? '';
		const own = stem ? stem.charAt(0).toUpperCase() + stem.slice(1) : '';
		for (const imp of extractImports(String(sf.content ?? ''))) {
			if (imp.endsWith('ServerFactory') && imp !== own) workerFactories.add(imp);
		}
	}
	const platformIds: string[] = [];
	const platformStatuses: Record<string, string> = {};
	if (typeof snap.platformsJson === 'string' && snap.platformsJson.trim()) {
		try {
			const raw: unknown = JSON.parse(snap.platformsJson);
			const list = isRecord(raw) && Array.isArray(raw.platforms) ? raw.platforms : [];
			for (const item of list) {
				if (!isRecord(item) || typeof item.id !== 'string') continue;
				const id = item.id.toLowerCase();
				platformIds.push(id);
				platformStatuses[id] = typeof item.status === 'string' ? item.status : 'unknown';
			}
		} catch {
			// Ignore malformed platforms config.
		}
	}
	const platformAdapters: Record<string, string[]> = {};
	for (const raw of toStringList(snap.adapterPaths)) {
		const rel = raw.toLowerCase();
		for (const id of KNOWN_PLATFORMS) {
			if (rel.includes(`/${id}/`) || rel.includes(`-${id}`) || (id === 'web' && rel.includes('hub/src/adapters'))) {
				platformAdapters[id] = [...(platformAdapters[id] ?? []), rel];
			}
		}
	}
	const pages = (Array.isArray(snap.pageFiles) ? snap.pageFiles.filter(isRecord) : []).map((pf) => {
		const text = String(pf.content ?? '');
		const file = String(pf.file ?? '');
		const parts = [...new Set([...text.matchAll(DATA_PART_RE)].map((m) => m[1].trim()))];
		return {
			page: normPage(String(pf.component ?? file)),
			file,
			imports: extractImports(text),
			calls: extractCalls(file, text),
			dataParts: parts
		};
	});
	const componentImports = (Array.isArray(snap.componentFiles) ? snap.componentFiles.filter(isRecord) : []).flatMap((cf) => {
		const imps = extractImports(String(cf.content ?? ''));
		return imps.length ? [{ file: String(cf.file ?? ''), component: String(cf.component ?? ''), factories: imps }] : [];
	});
	return {
		factories,
		workerFactories: [...workerFactories],
		priorNames,
		apiRoutes,
		platformIds,
		platformStatuses,
		platformAdapters,
		pages,
		componentImports,
		hostUse: isRecord(snap.hostUse) ? snap.hostUse : undefined
	};
}
function selectPages(spec: Rec, targetKey: string | undefined): Rec[] {
	const pages = Array.isArray(spec.pages) ? spec.pages.filter(isRecord) : [];
	if (!targetKey) return pages;
	const matched = pages.filter((p) => String(p.page ?? '') === targetKey);
	if (matched.length) return matched;
	const sources = toStringList(spec.sources);
	return sources.some((s) => !s.endsWith('hub-home/hubContracts.json')) ? pages : [];
}

export async function executeApplyRules(input: Record<string, unknown>): Promise<Record<string, unknown>> {
	for (const name of ['parsed-spec', 'repo-snapshot', 'target']) {
		if (input[name] === undefined) {
			throw Object.assign(new Error(`missing input ${name}`), { code: 'INVALID_SNAPSHOT' });
		}
	}
	const spec = isRecord(input['parsed-spec']) ? input['parsed-spec'] : {};
	const snap = isRecord(input['repo-snapshot']) ? input['repo-snapshot'] : {};
	const rawTarget = typeof input.target === 'string' && input.target.trim() ? input.target : undefined;
	const targetKey = rawTarget ? normPage(rawTarget) : undefined;
	const repo = buildRepoState(snap);
	const pages = selectPages(spec, targetKey);
	const standalone = targetKey ? [] : Array.isArray(spec.standaloneFactories) ? spec.standaloneFactories.filter(isRecord) : [];
	const allRefs = [...pages.flatMap((p) => (Array.isArray(p.factories) ? p.factories.filter(isRecord) : [])), ...standalone];
	const plannedReasons = new Map<string, string>();
	for (const r of allRefs) {
		const n = String(r.name ?? '');
		if (r.planned === true && !plannedReasons.has(n)) {
			plannedReasons.set(n, typeof r.plannedReason === 'string' ? r.plannedReason : 'planned / not in repo yet');
		}
	}
	const grouped = new Map<string, { rep: Rec; pages: string[] }>();
	for (const r of allRefs) {
		const n = String(r.name ?? '');
		const side = r.side === 'shared' ? 'client' : String(r.side ?? 'client');
		const key = `${n}|${side}|${String(r.group ?? 'shared')}|${String(r.platform ?? '')}`;
		const pr = plannedReasons.get(n);
		const norm = pr ? { ...r, planned: true, plannedReason: pr } : r;
		const existing = grouped.get(key);
		if (!existing) grouped.set(key, { rep: norm, pages: typeof r.page === 'string' ? [r.page] : [] });
		else if (typeof r.page === 'string' && !existing.pages.includes(r.page)) existing.pages.push(r.page);
	}
	const workers = new Set(repo.workerFactories);
	const findings: Finding[] = [];
	const checkedFactories = new Set<string>();
	const emit = (f: Finding) => findings.push(f);
	for (const { rep, pages: refPages } of grouped.values()) {
		const name = String(rep.name ?? '');
		checkedFactories.add(name);
		const info = repo.factories[name];
		const page = refPages.length ? [...refPages].sort().join(', ') : undefined;
		const source = typeof rep.source === 'string' ? rep.source : undefined;
		const where = page ? `page "${page}" (${source ?? ''})` : (source ?? '');
		if (!info?.hasDesignJson) {
			if (rep.planned === true || info?.planned) {
				const reason = String(rep.plannedReason ?? info?.plannedReason ?? 'planned / not in repo yet');
				emit({ code: 'planned-factory', severity: 'warning', factory: name, page, source, message: `${name} is marked ${reason} (referenced on ${where}; designs/factories/${name}/factory.json not in repo yet).` });
			} else {
				emit({ code: 'missing-factory', severity: 'error', factory: name, page, source, message: `${name} is referenced on ${where} but designs/factories/${name}/factory.json does not exist.` });
			}
		} else if (!info.built) {
			if (rep.planned === true || info.planned) {
				emit({ code: 'planned-factory', severity: 'warning', factory: name, page, source, message: `${name} is marked planned and has no built output in output/built-factories/${name} yet.` });
			} else {
				emit({ code: 'missing-built-factory', severity: 'error', factory: name, page, source, message: `${name} has designs/factories/${name}/factory.json but is not built in output/built-factories/${name}.` });
			}
		}
		if (info) {
			const serverSide = info.side === 'server' || workers.has(name) || name in repo.priorNames;
			const isClient = rep.side === 'client' || rep.side === 'shared';
			const suffix = page ? ` on page "${page}"` : '';
			const why = info.relaysApiRoute
				? `relays ${info.relaysApiRoute}`
				: name in repo.priorNames
					? `dispatches to ${repo.priorNames[name]} in Worker`
					: workers.has(name)
						? 'registered in Worker dispatch'
						: `has placement "${info.placements.join(', ')}" in factory.json`;
			if (isClient && serverSide) {
				emit({ code: 'wrong-side-placement', severity: 'error', factory: name, page, source, message: `${name} is placed on the client side${suffix}, but it is a server factory (${why}).` });
			} else if (rep.side === 'server' && info.side === 'client' && !serverSide && !info.relaysApiRoute) {
				emit({ code: 'wrong-side-placement', severity: 'error', factory: name, page, source, message: `${name} is placed on the server side${suffix}, but its factory.json declares client-only placement.` });
			}
		}
		if (rep.group === 'platform' && typeof rep.platform === 'string' && repo.platformIds.length) {
			const pl = rep.platform;
			const suffix = page ? ` on page "${page}"` : '';
			if (!repo.platformIds.includes(pl)) {
				emit({ code: 'platform-mismatch', severity: 'error', factory: name, page, source, message: `${name} is grouped under platform "${pl}"${suffix}, which is not listed in harness.platforms.json.` });
			} else {
				const st = repo.platformStatuses[pl];
				const ad = repo.platformAdapters[pl] ?? [];
				if (st === 'not-configured' || !ad.length) {
					const why = st === 'not-configured' ? `marked "${st}" in harness.platforms.json` : 'has no matching platform adapter';
					emit({ code: 'platform-mismatch', severity: 'error', factory: name, page, source, message: `${name} is grouped under platform "${pl}"${suffix}, but platform "${pl}" ${why}.` });
				}
			}
		}
	}
	for (const r of allRefs) {
		const name = String(r.name ?? '');
		const info = repo.factories[name];
		if (!info?.hasDesignJson) continue;
		const page = typeof r.page === 'string' ? r.page : undefined;
		const source = typeof r.source === 'string' ? r.source : undefined;
		for (const kind of ['modules', 'inputs', 'outputs'] as const) {
			const exp = toStringList(r[kind]).filter((item) => IDENT_PORT_RE.test(item));
			const act = info[kind];
			if (!exp.length || !act.length) continue;
			const set = new Set(act.map(normPort));
			const missing = exp.filter((item) => !set.has(normPort(item)));
			if (missing.length) {
				emit({
					code: 'interface-mismatch',
					severity: 'error',
					factory: name,
					page,
					source,
					message: `${name} declares ${kind} [${act.join(', ')}], which do not match design ${kind} [${missing.join(', ')}]${page ? ` on page "${page}"` : ''}.`
				});
			}
		}
	}
	return { 'repo-state': repo, 'rule-findings': findings, 'checked-factories': [...checkedFactories].sort() };
}
