// service.factoryreferencecheckfactory-compare-references (service): Compare page factory imports and call-site passed keys against declared design entries in both directions, merge rule and component findings, and compute errors, warnings, checked pages, checked factories, and validity.
type Rec = Record<string, unknown>;
interface Finding {
	code: string;
	severity: 'error' | 'warning';
	factory?: string;
	page?: string;
	component?: string;
	source?: string;
	message: string;
}

function isRecord(v: unknown): v is Rec {
	return typeof v === 'object' && v !== null && !Array.isArray(v);
}
function toStringList(v: unknown): string[] {
	return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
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
/** Why a factory's named host module does not prove the app uses it. */
function hostProblem(hostUse: unknown, name: string): string | undefined {
	if (!isRecord(hostUse)) return undefined;
	const use = hostUse[name];
	if (!isRecord(use)) return 'the design names no host module for it';
	if (use.live !== true) return `${String(use.host)} is not loaded by the app`;
	return use.uses === true ? undefined : `${String(use.host)} does not import it`;
}
function selectPages(spec: Rec, targetKey: string | undefined): Rec[] {
	const pages = Array.isArray(spec.pages) ? spec.pages.filter(isRecord) : [];
	if (!targetKey) return pages;
	const matched = pages.filter((p) => String(p.page ?? '') === targetKey);
	if (matched.length) return matched;
	return toStringList(spec.sources).some((s) => !s.endsWith('hub-home/hubContracts.json')) ? pages : [];
}
function records(v: unknown): Rec[] {
	return Array.isArray(v) ? v.filter(isRecord) : [];
}
function requireInputs(input: Rec, names: string[]): void {
	for (const name of names) {
		if (input[name] === undefined) throw Object.assign(new Error(`missing input ${name}`), { code: 'INVALID_SNAPSHOT' });
	}
}
function targetKeyOf(target: unknown): string | undefined {
	return typeof target === 'string' && target.trim() ? normPage(target) : undefined;
}
/** Collects findings once each, keyed by their visible fields. */
function findingCollector() {
	const seen = new Set<string>();
	const findings: Finding[] = [];
	const emit = (f: Finding) => {
		const key = [f.code, f.severity, f.factory ?? '', f.page ?? '', f.component ?? '', f.message].join('|');
		if (seen.has(key)) return;
		seen.add(key);
		findings.push(f);
	};
	return { findings, emit };
}
function declaredByPage(designPages: Rec[]): Map<string, Map<string, Rec>> {
	const byPage = new Map<string, Map<string, Rec>>();
	for (const p of designPages) {
		const pn = String(p.page ?? '');
		const bucket = byPage.get(pn) ?? new Map<string, Rec>();
		for (const ref of records(p.factories)) bucket.set(String(ref.name ?? ''), ref);
		byPage.set(pn, bucket);
	}
	return byPage;
}
function callFinding(call: Rec, pn: string, file: string, repoFactories: Rec): Finding | undefined {
	const factory = String(call.factory ?? '');
	const info = repoFactories[factory];
	const declaredInputs = isRecord(info) ? toStringList(info.inputs) : [];
	if (!declaredInputs.length) return undefined;
	const set = new Set(declaredInputs.map(normPort));
	const extra = toStringList(call.passedKeys).filter((k) => !set.has(normPort(k)));
	if (!extra.length) return undefined;
	const source = String(call.file ?? file);
	return {
		code: 'interface-mismatch',
		severity: 'error',
		factory,
		page: pn,
		source,
		message: `Page ${source} passes [${extra.join(', ')}] to ${factory}, but factory.json declares inputs [${declaredInputs.join(', ')}].`
	};
}
/** Page code that imports unlisted factories or passes undeclared inputs. */
function checkActualPage(actual: Rec, bucket: Map<string, Rec>, repoFactories: Rec, emit: (f: Finding) => void): void {
	const pn = String(actual.page ?? '');
	const file = String(actual.file ?? '');
	for (const imp of toStringList(actual.imports)) {
		if (bucket.has(imp)) continue;
		emit({ code: 'page-uses-unlisted-factory', severity: 'error', factory: imp, page: pn, source: file, message: `Page ${file} imports ${imp}, which is not listed in the design for "${pn}".` });
	}
	for (const call of records(actual.calls)) {
		const f = callFinding(call, pn, file, repoFactories);
		if (f) emit(f);
	}
}
function groupActualPages(repoPages: Rec[]): Map<string, Rec[]> {
	const actualByPage = new Map<string, Rec[]>();
	for (const actual of repoPages) {
		const pn = String(actual.page ?? '');
		const list = actualByPage.get(pn) ?? [];
		list.push(actual);
		actualByPage.set(pn, list);
	}
	return actualByPage;
}
interface UsageContext {
	pn: string;
	actuals: Rec[];
	imported: Set<string>;
	repo: Rec;
	workers: Set<string>;
	priorNames: Rec;
}
/** Why a design-listed factory is not used by the page, if it is not. */
function unusedReason(ref: Rec, name: string, ctx: UsageContext): string | undefined {
	const { pn } = ctx;
	if (ref.side === 'server') {
		if (ctx.workers.has(name) || name in ctx.priorNames) return undefined;
		return `Design lists server factory ${name} for page "${pn}", but it is not wired in Worker dispatch.`;
	}
	if (ref.viaShell === true) {
		const problem = hostProblem(ctx.repo.hostUse, name);
		return problem ? `Design lists ${name} for page "${pn}" through a shared view, but ${problem}.` : undefined;
	}
	if (ctx.imported.has(name)) return undefined;
	return `Design lists ${name} for page "${pn}", but ${ctx.actuals.map((a) => String(a.file ?? '')).join(', ')} does not import it.`;
}
function checkDesignPage(p: Rec, ctx: UsageContext, emit: (f: Finding) => void): void {
	for (const ref of records(p.factories)) {
		if (ref.planned === true) continue;
		const name = String(ref.name ?? '');
		const message = unusedReason(ref, name, ctx);
		if (message) emit({ code: 'design-lists-unused-factory', severity: 'error', factory: name, page: ctx.pn, source: String(ref.source ?? ''), message });
	}
}
function checkDesignUsage(designPages: Rec[], repo: Rec, repoPages: Rec[], emit: (f: Finding) => void): void {
	const actualByPage = groupActualPages(repoPages);
	const workers = new Set(toStringList(repo.workerFactories));
	const priorNames = isRecord(repo.priorNames) ? repo.priorNames : {};
	for (const p of designPages) {
		const pn = String(p.page ?? '');
		const actuals = actualByPage.get(pn);
		if (!actuals?.length) continue;
		const imported = new Set(actuals.flatMap((a) => toStringList(a.imports)));
		checkDesignPage(p, { pn, actuals, imported, repo, workers, priorNames }, emit);
	}
}
function emitRecords(list: unknown, emit: (f: Finding) => void): void {
	for (const f of Array.isArray(list) ? list : []) {
		if (isRecord(f)) emit(f as unknown as Finding);
	}
}
function summarize(findings: Finding[], designPages: Rec[], checked: unknown): Record<string, unknown> {
	const errors = findings.filter((f) => f.severity === 'error');
	const warnings = findings.filter((f) => f.severity === 'warning');
	return {
		'checked-pages': [...new Set(designPages.map((p) => String(p.page ?? '')))].sort(),
		'checked-factories': [...new Set(toStringList(checked))].sort(),
		findings,
		errors,
		warnings,
		valid: errors.length === 0
	};
}

export async function executeCompareReferences(input: Record<string, unknown>): Promise<Record<string, unknown>> {
	requireInputs(input, ['parsed-spec', 'repo-state', 'target', 'rule-findings', 'component-findings', 'checked-factories']);
	const spec = isRecord(input['parsed-spec']) ? input['parsed-spec'] : {};
	const repo = isRecord(input['repo-state']) ? input['repo-state'] : {};
	const designPages = selectPages(spec, targetKeyOf(input.target));
	const { findings, emit } = findingCollector();
	emitRecords(input['rule-findings'], emit);
	emitRecords(input['component-findings'], emit);
	const declared = declaredByPage(designPages);
	const repoFactories = isRecord(repo.factories) ? repo.factories : {};
	const repoPages = records(repo.pages);
	for (const actual of repoPages) {
		const bucket = declared.get(String(actual.page ?? ''));
		if (bucket) checkActualPage(actual, bucket, repoFactories, emit);
	}
	checkDesignUsage(designPages, repo, repoPages, emit);
	return summarize(findings, designPages, input['checked-factories']);
}
