// service.factoryreferencecheckfactory-format-report (service): Format the factory-reference validation result into a clear plain-English summary listing checked sources, errors, and warnings.
interface Finding {
	code?: string;
	message?: string;
}

export async function executeFormatReport(input: Record<string, unknown>): Promise<Record<string, unknown>> {
	for (const name of ['phase', 'checked-sources', 'checked-pages', 'checked-factories', 'errors', 'warnings', 'findings', 'valid']) {
		if (input[name] === undefined) {
			throw Object.assign(new Error(`missing input ${name}`), { code: 'INVALID_SNAPSHOT' });
		}
	}
	const phase = String(input.phase ?? 'cli');
	const valid = Boolean(input.valid);
	const checkedSources = Array.isArray(input['checked-sources']) ? input['checked-sources'].map(String) : [];
	const errors = Array.isArray(input.errors) ? (input.errors as Finding[]) : [];
	const warnings = Array.isArray(input.warnings) ? (input.warnings as Finding[]) : [];
	const lines: string[] = [
		`Factory reference check (${phase}): ${valid ? 'PASSED' : 'FAILED'} — ${errors.length} error(s), ${warnings.length} warning(s)`
	];
	if (checkedSources.length) {
		lines.push(`Sources: ${checkedSources.join(', ')}`);
	}
	if (errors.length) {
		lines.push('', 'Errors:');
		for (const err of errors) {
			lines.push(`- [${String(err.code ?? 'error')}] ${String(err.message ?? '')}`);
		}
	}
	if (warnings.length) {
		lines.push('', 'Warnings:');
		for (const warn of warnings) {
			lines.push(`- [${String(warn.code ?? 'warning')}] ${String(warn.message ?? '')}`);
		}
	}
	const report = lines.join('\n');
	return { valid, summary: report, report };
}
