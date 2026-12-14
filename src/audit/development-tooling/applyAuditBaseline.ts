// @harness-uid u_yzueno3zht
import type { AuditBaselineSummary } from './auditBaseline.types';
import type { AuditResult } from './adapters/types';
import {
	auditBaselineFile,
	compareBaseline,
	describeEntry,
	measureFindings,
	readAuditBaseline
} from './auditBaseline';

/** Keeps only findings that are new or worse than recorded. Without a baseline nothing changes. */
export function applyAuditBaseline(root: string, result: AuditResult): AuditResult {
	const recorded = readAuditBaseline(root);
	if (!recorded) return result;
	const compared = compareBaseline(recorded, measureFindings(root, result.findings));
	return {
		...result,
		findings: compared.failing.map(({ finding, recorded: worst }) =>
			worst === undefined
				? finding
				: { ...finding, message: `${finding.message} The recorded debt allows ${worst}.` }
		),
		baseline: {
			known: compared.known.length,
			outdated: compared.outdated.map(
				({ entry, now }) =>
					`${describeEntry(entry)} ${now ? `is now ${now.value}` : 'is fixed'} but still listed`
			)
		}
	};
}

export function renderAuditBaseline({ known, outdated }: AuditBaselineSummary): string {
	return [
		`Known debt: ${known} findings recorded in ${auditBaselineFile}.`,
		...outdated.map((line) => `- ${line}`),
		...(outdated.length ? ['Run harness audit . --update-baseline to shorten the list.'] : [])
	].join('\n');
}
