// service.factoryreferencecheckfactory-compare-components (service): Check that components in design/prototype metadata and Svelte source files take props only and do not reference or directly import factories.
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
function designFindings(page: Rec): Finding[] {
	const pageName = String(page.page ?? '');
	const source = String(page.source ?? '');
	return records(page.components).flatMap((comp) => {
		const compName = String(comp.name ?? '');
		return toStringList(comp.factoryRefs).map((factoryName) => ({
			code: 'component-references-factory',
			severity: 'error' as const,
			component: compName,
			factory: factoryName,
			page: pageName,
			source,
			message: `Component "${compName}" references ${factoryName} in ${source}; components must take props only.`
		}));
	});
}
function importFindings(repo: Rec): Finding[] {
	return records(repo.componentImports).flatMap((comp) => {
		const compName = String(comp.component ?? '');
		const file = String(comp.file ?? '');
		return toStringList(comp.factories).map((factoryName) => ({
			code: 'component-references-factory',
			severity: 'error' as const,
			component: compName,
			factory: factoryName,
			source: file,
			message: `Component ${file} imports ${factoryName} directly; components must take props only.`
		}));
	});
}

export async function executeCompareComponents(input: Record<string, unknown>): Promise<Record<string, unknown>> {
	requireInputs(input, ['parsed-spec', 'repo-state', 'target']);
	const spec = isRecord(input['parsed-spec']) ? input['parsed-spec'] : {};
	const repo = isRecord(input['repo-state']) ? input['repo-state'] : {};
	const targetKey = targetKeyOf(input.target);
	const findings: Finding[] = selectPages(spec, targetKey).flatMap(designFindings);
	if (!targetKey) findings.push(...importFindings(repo));
	return { 'component-findings': findings };
}
