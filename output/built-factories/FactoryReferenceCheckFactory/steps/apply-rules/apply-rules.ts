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
function records(v: unknown): Rec[] {
	return Array.isArray(v) ? v.filter(isRecord) : [];
}
function emptyFactory(name: string): RepoFactoryInfo {
	return { name, hasDesignJson: false, hasSourceFile: false, built: false, placements: [], side: 'unknown', inputs: [], outputs: [], modules: [], summary: '', planned: false };
}
function collectFactories(snap: Rec): Record<string, RepoFactoryInfo> {
	const factories: Record<string, RepoFactoryInfo> = {};
	const ensure = (name: string): RepoFactoryInfo => (factories[name] ??= emptyFactory(name));
	for (const f of records(snap.factoryJsons)) {
		factories[String(f.name)] = parseFactoryJson(String(f.name), String(f.content ?? '{}'));
	}
	for (const n of toStringList(snap.builtFactories)) ensure(n).built = true;
	for (const n of toStringList(snap.sourceFactories)) ensure(n).hasSourceFile = true;
	return factories;
}
interface WorkerDispatch {
	workers: Set<string>;
	priorNames: Record<string, string>;
	apiRoutes: Record<string, string[]>;
}
function readDispatchTables(dispatch: string, out: WorkerDispatch): void {
	const hm = dispatch.match(/const\s+WORKER_HANDLERS[^=]*=\s*\{([\s\S]*?)\};/);
	if (hm) for (const m of hm[1].matchAll(/^\s*([A-Z][A-Za-z0-9]*Factory)\s*:/gm)) out.workers.add(m[1]);
	const pm = dispatch.match(/const\s+priorNames[^=]*=\s*\{([\s\S]*?)\};/);
	if (pm) {
		for (const m of pm[1].matchAll(/([A-Z][A-Za-z0-9]*Factory)\s*:\s*['"]([A-Z][A-Za-z0-9]*Factory)['"]/g)) {
			out.priorNames[m[1]] = m[2];
			out.workers.add(m[1]);
		}
	}
	for (const m of dispatch.matchAll(/bind\(\s*['"]([A-Z][A-Za-z0-9]*Factory)['"]\s*,\s*\[([\s\S]*?)\]/g)) {
		const routes = [...m[2].matchAll(/['"]([^'"]+)['"]/g)].map((r) => r[1]);
		out.apiRoutes[m[1]] = [...(out.apiRoutes[m[1]] ?? []), ...routes];
		out.workers.add(m[1]);
	}
}
function ownFactoryName(file: string): string {
	const stem = (file.split('/').pop()?.replace(/\.[a-z]+$/, '') ?? '').split('.')[0] ?? '';
	return stem ? stem.charAt(0).toUpperCase() + stem.slice(1) : '';
}
function readServerImports(snap: Rec, workers: Set<string>): void {
	for (const sf of records(snap.nonTestSources)) {
		const own = ownFactoryName(String(sf.file ?? ''));
		for (const imp of extractImports(String(sf.content ?? ''))) {
			if (imp.endsWith('ServerFactory') && imp !== own) workers.add(imp);
		}
	}
}
function collectWorkerDispatch(snap: Rec): WorkerDispatch {
	const out: WorkerDispatch = { workers: new Set<string>(), priorNames: {}, apiRoutes: {} };
	readDispatchTables(typeof snap.dispatchText === 'string' ? snap.dispatchText : '', out);
	const tracker = typeof snap.trackerText === 'string' ? snap.trackerText : '';
	for (const m of tracker.matchAll(/^\s*([A-Z][A-Za-z0-9]*Factory)\s*:/gm)) out.workers.add(m[1]);
	readServerImports(snap, out.workers);
	return out;
}
function parsePlatformList(text: string): unknown[] {
	try {
		const raw: unknown = JSON.parse(text);
		return isRecord(raw) && Array.isArray(raw.platforms) ? raw.platforms : [];
	} catch {
		// Ignore malformed platforms config.
		return [];
	}
}
function collectPlatforms(snap: Rec): { platformIds: string[]; platformStatuses: Record<string, string> } {
	const platformIds: string[] = [];
	const platformStatuses: Record<string, string> = {};
	const text = typeof snap.platformsJson === 'string' ? snap.platformsJson : '';
	for (const item of text.trim() ? parsePlatformList(text) : []) {
		if (!isRecord(item) || typeof item.id !== 'string') continue;
		const id = item.id.toLowerCase();
		platformIds.push(id);
		platformStatuses[id] = typeof item.status === 'string' ? item.status : 'unknown';
	}
	return { platformIds, platformStatuses };
}
function adapterMatches(rel: string, id: string): boolean {
	return rel.includes(`/${id}/`) || rel.includes(`-${id}`) || (id === 'web' && rel.includes('hub/src/adapters'));
}
function collectAdapters(snap: Rec): Record<string, string[]> {
	const platformAdapters: Record<string, string[]> = {};
	for (const raw of toStringList(snap.adapterPaths)) {
		const rel = raw.toLowerCase();
		for (const id of KNOWN_PLATFORMS) {
			if (adapterMatches(rel, id)) platformAdapters[id] = [...(platformAdapters[id] ?? []), rel];
		}
	}
	return platformAdapters;
}
function collectPages(snap: Rec) {
	return records(snap.pageFiles).map((pf) => {
		const text = String(pf.content ?? '');
		const file = String(pf.file ?? '');
		const parts = [...new Set([...text.matchAll(DATA_PART_RE)].map((m) => m[1].trim()))];
		return { page: normPage(String(pf.component ?? file)), file, imports: extractImports(text), calls: extractCalls(file, text), dataParts: parts };
	});
}
function collectComponentImports(snap: Rec) {
	return records(snap.componentFiles).flatMap((cf) => {
		const imps = extractImports(String(cf.content ?? ''));
		return imps.length ? [{ file: String(cf.file ?? ''), component: String(cf.component ?? ''), factories: imps }] : [];
	});
}
function buildRepoState(snap: Rec) {
	const factories = collectFactories(snap);
	const { workers, priorNames, apiRoutes } = collectWorkerDispatch(snap);
	const { platformIds, platformStatuses } = collectPlatforms(snap);
	return {
		factories,
		workerFactories: [...workers],
		priorNames,
		apiRoutes,
		platformIds,
		platformStatuses,
		platformAdapters: collectAdapters(snap),
		pages: collectPages(snap),
		componentImports: collectComponentImports(snap),
		hostUse: isRecord(snap.hostUse) ? snap.hostUse : undefined
	};
}
type RepoState = ReturnType<typeof buildRepoState>;
interface RefContext {
	name: string;
	rep: Rec;
	info: RepoFactoryInfo | undefined;
	page?: string;
	source?: string;
	where: string;
	suffix: string;
}
function selectPages(spec: Rec, targetKey: string | undefined): Rec[] {
	const pages = Array.isArray(spec.pages) ? spec.pages.filter(isRecord) : [];
	if (!targetKey) return pages;
	const matched = pages.filter((p) => String(p.page ?? '') === targetKey);
	if (matched.length) return matched;
	const sources = toStringList(spec.sources);
	return sources.some((s) => !s.endsWith('hub-home/hubContracts.json')) ? pages : [];
}

function isPlanned(ctx: RefContext): boolean {
	return ctx.rep.planned === true || Boolean(ctx.info?.planned);
}
function presenceFinding(ctx: RefContext): Finding | undefined {
	const { name, info, page, source, where } = ctx;
	const base = { factory: name, page, source };
	if (!info?.hasDesignJson) {
		if (!isPlanned(ctx)) return { code: 'missing-factory', severity: 'error', ...base, message: `${name} is referenced on ${where} but designs/factories/${name}/factory.json does not exist.` };
		const reason = String(ctx.rep.plannedReason ?? info?.plannedReason ?? 'planned / not in repo yet');
		return { code: 'planned-factory', severity: 'warning', ...base, message: `${name} is marked ${reason} (referenced on ${where}; designs/factories/${name}/factory.json not in repo yet).` };
	}
	if (info.built) return undefined;
	if (isPlanned(ctx)) return { code: 'planned-factory', severity: 'warning', ...base, message: `${name} is marked planned and has no built output in output/built-factories/${name} yet.` };
	return { code: 'missing-built-factory', severity: 'error', ...base, message: `${name} has designs/factories/${name}/factory.json but is not built in output/built-factories/${name}.` };
}
function serverReason(name: string, info: RepoFactoryInfo, repo: RepoState, workers: Set<string>): string {
	if (info.relaysApiRoute) return `relays ${info.relaysApiRoute}`;
	if (name in repo.priorNames) return `dispatches to ${repo.priorNames[name]} in Worker`;
	if (workers.has(name)) return 'registered in Worker dispatch';
	return `has placement "${info.placements.join(', ')}" in factory.json`;
}
function sideFinding(ctx: RefContext, repo: RepoState, workers: Set<string>): Finding | undefined {
	const { name, info, rep, page, source, suffix } = ctx;
	if (!info) return undefined;
	const serverSide = info.side === 'server' || workers.has(name) || name in repo.priorNames;
	const isClient = rep.side === 'client' || rep.side === 'shared';
	const base = { code: 'wrong-side-placement', severity: 'error' as const, factory: name, page, source };
	if (isClient && serverSide) {
		return { ...base, message: `${name} is placed on the client side${suffix}, but it is a server factory (${serverReason(name, info, repo, workers)}).` };
	}
	if (rep.side === 'server' && info.side === 'client' && !serverSide && !info.relaysApiRoute) {
		return { ...base, message: `${name} is placed on the server side${suffix}, but its factory.json declares client-only placement.` };
	}
	return undefined;
}
function platformProblem(pl: string, repo: RepoState): string | undefined {
	if (!repo.platformIds.includes(pl)) return 'missing';
	const st = repo.platformStatuses[pl];
	if (st === 'not-configured') return `marked "${st}" in harness.platforms.json`;
	return (repo.platformAdapters[pl] ?? []).length ? undefined : 'has no matching platform adapter';
}
function platformFinding(ctx: RefContext, repo: RepoState): Finding | undefined {
	const { name, rep, page, source, suffix } = ctx;
	if (rep.group !== 'platform' || typeof rep.platform !== 'string' || !repo.platformIds.length) return undefined;
	const pl = rep.platform;
	const problem = platformProblem(pl, repo);
	if (!problem) return undefined;
	const message =
		problem === 'missing'
			? `${name} is grouped under platform "${pl}"${suffix}, which is not listed in harness.platforms.json.`
			: `${name} is grouped under platform "${pl}"${suffix}, but platform "${pl}" ${problem}.`;
	return { code: 'platform-mismatch', severity: 'error', factory: name, page, source, message };
}
function interfaceFindings(r: Rec, info: RepoFactoryInfo): Finding[] {
	const name = String(r.name ?? '');
	const page = typeof r.page === 'string' ? r.page : undefined;
	const source = typeof r.source === 'string' ? r.source : undefined;
	const out: Finding[] = [];
	for (const kind of ['modules', 'inputs', 'outputs'] as const) {
		const exp = toStringList(r[kind]).filter((item) => IDENT_PORT_RE.test(item));
		const act = info[kind];
		if (!exp.length || !act.length) continue;
		const set = new Set(act.map(normPort));
		const missing = exp.filter((item) => !set.has(normPort(item)));
		if (!missing.length) continue;
		const at = page ? ` on page "${page}"` : '';
		out.push({ code: 'interface-mismatch', severity: 'error', factory: name, page, source, message: `${name} declares ${kind} [${act.join(', ')}], which do not match design ${kind} [${missing.join(', ')}]${at}.` });
	}
	return out;
}
function requireInputs(input: Rec, names: string[]): void {
	for (const name of names) {
		if (input[name] === undefined) throw Object.assign(new Error(`missing input ${name}`), { code: 'INVALID_SNAPSHOT' });
	}
}
function collectRefs(spec: Rec, pages: Rec[], targetKey: string | undefined): Rec[] {
	const standalone = targetKey ? [] : records(spec.standaloneFactories);
	return [...pages.flatMap((p) => records(p.factories)), ...standalone];
}
function plannedReasonsOf(allRefs: Rec[]): Map<string, string> {
	const plannedReasons = new Map<string, string>();
	for (const r of allRefs) {
		const n = String(r.name ?? '');
		if (r.planned !== true || plannedReasons.has(n)) continue;
		plannedReasons.set(n, typeof r.plannedReason === 'string' ? r.plannedReason : 'planned / not in repo yet');
	}
	return plannedReasons;
}
function groupRefs(allRefs: Rec[]): Map<string, { rep: Rec; pages: string[] }> {
	const plannedReasons = plannedReasonsOf(allRefs);
	const grouped = new Map<string, { rep: Rec; pages: string[] }>();
	for (const r of allRefs) {
		const n = String(r.name ?? '');
		const side = r.side === 'shared' ? 'client' : String(r.side ?? 'client');
		const key = `${n}|${side}|${String(r.group ?? 'shared')}|${String(r.platform ?? '')}`;
		const pr = plannedReasons.get(n);
		const existing = grouped.get(key);
		if (!existing) grouped.set(key, { rep: pr ? { ...r, planned: true, plannedReason: pr } : r, pages: typeof r.page === 'string' ? [r.page] : [] });
		else if (typeof r.page === 'string' && !existing.pages.includes(r.page)) existing.pages.push(r.page);
	}
	return grouped;
}
function refContext(rep: Rec, refPages: string[], repo: RepoState): RefContext {
	const name = String(rep.name ?? '');
	const page = refPages.length ? [...refPages].sort().join(', ') : undefined;
	const source = typeof rep.source === 'string' ? rep.source : undefined;
	const where = page ? `page "${page}" (${source ?? ''})` : (source ?? '');
	return { name, rep, info: repo.factories[name], page, source, where, suffix: page ? ` on page "${page}"` : '' };
}
function targetKeyOf(target: unknown): string | undefined {
	return typeof target === 'string' && target.trim() ? normPage(target) : undefined;
}

export async function executeApplyRules(input: Record<string, unknown>): Promise<Record<string, unknown>> {
	requireInputs(input, ['parsed-spec', 'repo-snapshot', 'target']);
	const spec = isRecord(input['parsed-spec']) ? input['parsed-spec'] : {};
	const snap = isRecord(input['repo-snapshot']) ? input['repo-snapshot'] : {};
	const targetKey = targetKeyOf(input.target);
	const repo = buildRepoState(snap);
	const allRefs = collectRefs(spec, selectPages(spec, targetKey), targetKey);
	const workers = new Set(repo.workerFactories);
	const findings: Finding[] = [];
	const checkedFactories = new Set<string>();
	for (const { rep, pages: refPages } of groupRefs(allRefs).values()) {
		const ctx = refContext(rep, refPages, repo);
		checkedFactories.add(ctx.name);
		for (const f of [presenceFinding(ctx), sideFinding(ctx, repo, workers), platformFinding(ctx, repo)]) if (f) findings.push(f);
	}
	for (const r of allRefs) {
		const info = repo.factories[String(r.name ?? '')];
		if (info?.hasDesignJson) findings.push(...interfaceFindings(r, info));
	}
	return { 'repo-state': repo, 'rule-findings': findings, 'checked-factories': [...checkedFactories].sort() };
}
