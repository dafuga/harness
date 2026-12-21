// @harness-uid u_srmhlkz2lx
import type { FactoryReferenceCheckValidatorResult } from '../FactoryReferenceCheckValidator.types';

/** @pure Formats a factory-reference validation result into a plain-English report. */
export function formatFactoryReferenceReport(result: FactoryReferenceCheckValidatorResult): string {
	const lines: string[] = [
		`Factory reference check (${result.phase}): ${result.valid ? 'PASSED' : 'FAILED'} — ${result.errors.length} error(s), ${result.warnings.length} warning(s)`
	];
	if (result.checkedSources.length) {
		lines.push(`Sources: ${result.checkedSources.join(', ')}`);
	}
	if (result.errors.length) {
		lines.push('', 'Errors:');
		for (const err of result.errors) {
			lines.push(`- [${err.code}] ${err.message}`);
		}
	}
	if (result.warnings.length) {
		lines.push('', 'Warnings:');
		for (const warn of result.warnings) {
			lines.push(`- [${warn.code}] ${warn.message}`);
		}
	}
	return lines.join('\n');
}
