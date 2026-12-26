// service.factoryreferencecheckfactory-format-report (service): Format the factory-reference validation result into a clear plain-English summary listing checked sources, errors, and warnings.
interface Finding {
	code?: string;
	message?: string;
}

const requiredInputs = ['phase', 'checked-sources', 'checked-pages', 'checked-factories', 'errors', 'warnings', 'findings', 'valid'];

function findings(value: unknown): Finding[] {
	return Array.isArray(value) ? (value as Finding[]) : [];
}

function section(title: string, items: Finding[], fallback: string): string[] {
	if (!items.length) return [];
	return ['', title, ...items.map((item) => `- [${String(item.code ?? fallback)}] ${String(item.message ?? '')}`)];
}

export async function executeFormatReport(input: Record<string, unknown>): Promise<Record<string, unknown>> {
	const missing = requiredInputs.find((name) => input[name] === undefined);
	if (missing !== undefined) throw Object.assign(new Error(`missing input ${missing}`), { code: 'INVALID_SNAPSHOT' });
	const phase = String(input.phase ?? 'cli');
	const valid = Boolean(input.valid);
	const checkedSources = Array.isArray(input['checked-sources']) ? input['checked-sources'].map(String) : [];
	const errors = findings(input.errors);
	const warnings = findings(input.warnings);
	const lines: string[] = [
		`Factory reference check (${phase}): ${valid ? 'PASSED' : 'FAILED'} — ${errors.length} error(s), ${warnings.length} warning(s)`,
		...(checkedSources.length ? [`Sources: ${checkedSources.join(', ')}`] : []),
		...section('Errors:', errors, 'error'),
		...section('Warnings:', warnings, 'warning')
	];
	const report = lines.join('\n');
	return { valid, summary: report, report };
}
