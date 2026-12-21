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

export async function executeCompareComponents(input: Record<string, unknown>): Promise<Record<string, unknown>> {
	for (const name of ['parsed-spec', 'repo-state', 'target']) {
		if (input[name] === undefined) {
			throw Object.assign(new Error(`missing input ${name}`), { code: 'INVALID_SNAPSHOT' });
		}
	}
	const spec = isRecord(input['parsed-spec']) ? input['parsed-spec'] : {};
	const repo = isRecord(input['repo-state']) ? input['repo-state'] : {};
	const rawTarget = typeof input.target === 'string' && input.target.trim() ? input.target : undefined;
	const targetKey = rawTarget ? normPage(rawTarget) : undefined;
	const pages = selectPages(spec, targetKey);
	const findings: Finding[] = [];
	for (const page of pages) {
		const pageName = String(page.page ?? '');
		const source = String(page.source ?? '');
		for (const comp of Array.isArray(page.components) ? page.components.filter(isRecord) : []) {
			const compName = String(comp.name ?? '');
			for (const factoryName of toStringList(comp.factoryRefs)) {
				findings.push({
					code: 'component-references-factory',
					severity: 'error',
					component: compName,
					factory: factoryName,
					page: pageName,
					source,
					message: `Component "${compName}" references ${factoryName} in ${source}; components must take props only.`
				});
			}
		}
	}
	if (!targetKey) {
		for (const comp of Array.isArray(repo.componentImports) ? repo.componentImports.filter(isRecord) : []) {
			const compName = String(comp.component ?? '');
			const file = String(comp.file ?? '');
			for (const factoryName of toStringList(comp.factories)) {
				findings.push({
					code: 'component-references-factory',
					severity: 'error',
					component: compName,
					factory: factoryName,
					source: file,
					message: `Component ${file} imports ${factoryName} directly; components must take props only.`
				});
			}
		}
	}
	return { 'component-findings': findings };
}
