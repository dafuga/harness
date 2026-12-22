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

export async function executeCompareReferences(input: Record<string, unknown>): Promise<Record<string, unknown>> {
	for (const name of ['parsed-spec', 'repo-state', 'target', 'rule-findings', 'component-findings', 'checked-factories']) {
		if (input[name] === undefined) {
			throw Object.assign(new Error(`missing input ${name}`), { code: 'INVALID_SNAPSHOT' });
		}
	}
	const spec = isRecord(input['parsed-spec']) ? input['parsed-spec'] : {};
	const repo = isRecord(input['repo-state']) ? input['repo-state'] : {};
	const rawTarget = typeof input.target === 'string' && input.target.trim() ? input.target : undefined;
	const targetKey = rawTarget ? normPage(rawTarget) : undefined;
	const designPages = selectPages(spec, targetKey);
	const seen = new Set<string>();
	const findings: Finding[] = [];
	const emit = (f: Finding) => {
		const key = [f.code, f.severity, f.factory ?? '', f.page ?? '', f.component ?? '', f.message].join('|');
		if (seen.has(key)) return;
		seen.add(key);
		findings.push(f);
	};
	for (const f of Array.isArray(input['rule-findings']) ? input['rule-findings'] : []) {
		if (isRecord(f)) emit(f as unknown as Finding);
	}
	for (const f of Array.isArray(input['component-findings']) ? input['component-findings'] : []) {
		if (isRecord(f)) emit(f as unknown as Finding);
	}
	const declaredByPage = new Map<string, Map<string, Rec>>();
	for (const p of designPages) {
		const pn = String(p.page ?? '');
		const bucket = declaredByPage.get(pn) ?? new Map<string, Rec>();
		for (const ref of Array.isArray(p.factories) ? p.factories.filter(isRecord) : []) {
			bucket.set(String(ref.name ?? ''), ref);
		}
		declaredByPage.set(pn, bucket);
	}
	const repoFactories = isRecord(repo.factories) ? repo.factories : {};
	const repoPages = Array.isArray(repo.pages) ? repo.pages.filter(isRecord) : [];
	for (const actual of repoPages) {
		const pn = String(actual.page ?? '');
		const file = String(actual.file ?? '');
		const bucket = declaredByPage.get(pn);
		if (!bucket) continue;
		for (const imp of toStringList(actual.imports)) {
			if (bucket.has(imp)) continue;
			emit({
				code: 'page-uses-unlisted-factory',
				severity: 'error',
				factory: imp,
				page: pn,
				source: file,
				message: `Page ${file} imports ${imp}, which is not listed in the design for "${pn}".`
			});
		}
		for (const call of Array.isArray(actual.calls) ? actual.calls.filter(isRecord) : []) {
			const factory = String(call.factory ?? '');
			const info = repoFactories[factory];
			const declaredInputs = isRecord(info) ? toStringList(info.inputs) : [];
			if (!declaredInputs.length) continue;
			const set = new Set(declaredInputs.map(normPort));
			const extra = toStringList(call.passedKeys).filter((k) => !set.has(normPort(k)));
			if (!extra.length) continue;
			emit({
				code: 'interface-mismatch',
				severity: 'error',
				factory,
				page: pn,
				source: String(call.file ?? file),
				message: `Page ${String(call.file ?? file)} passes [${extra.join(', ')}] to ${factory}, but factory.json declares inputs [${declaredInputs.join(', ')}].`
			});
		}
	}
	const actualByPage = new Map<string, Rec[]>();
	for (const actual of repoPages) {
		const pn = String(actual.page ?? '');
		const list = actualByPage.get(pn) ?? [];
		list.push(actual);
		actualByPage.set(pn, list);
	}
	const workers = new Set(toStringList(repo.workerFactories));
	const priorNames = isRecord(repo.priorNames) ? repo.priorNames : {};
	for (const p of designPages) {
		const pn = String(p.page ?? '');
		const actuals = actualByPage.get(pn);
		if (!actuals?.length) continue;
		const imported = new Set(actuals.flatMap((a) => toStringList(a.imports)));
		for (const ref of Array.isArray(p.factories) ? p.factories.filter(isRecord) : []) {
			if (ref.planned === true) continue;
			const name = String(ref.name ?? '');
			const source = String(ref.source ?? '');
			if (ref.side === 'server') {
				if (workers.has(name) || name in priorNames) continue;
				emit({
					code: 'design-lists-unused-factory',
					severity: 'error',
					factory: name,
					page: pn,
					source,
					message: `Design lists server factory ${name} for page "${pn}", but it is not wired in Worker dispatch.`
				});
			} else if (ref.viaShell === true) {
				const problem = hostProblem(repo.hostUse, name);
				if (!problem) continue;
				emit({
					code: 'design-lists-unused-factory',
					severity: 'error',
					factory: name,
					page: pn,
					source,
					message: `Design lists ${name} for page "${pn}" through a shared view, but ${problem}.`
				});
			} else if (!imported.has(name)) {
				emit({
					code: 'design-lists-unused-factory',
					severity: 'error',
					factory: name,
					page: pn,
					source,
					message: `Design lists ${name} for page "${pn}", but ${actuals.map((a) => String(a.file ?? '')).join(', ')} does not import it.`
				});
			}
		}
	}
	const errors = findings.filter((f) => f.severity === 'error');
	const warnings = findings.filter((f) => f.severity === 'warning');
	const checkedPages = [...new Set(designPages.map((p) => String(p.page ?? '')))].sort();
	const checkedFactories = [...new Set(toStringList(input['checked-factories']))].sort();
	return {
		'checked-pages': checkedPages,
		'checked-factories': checkedFactories,
		findings,
		errors,
		warnings,
		valid: errors.length === 0
	};
}
