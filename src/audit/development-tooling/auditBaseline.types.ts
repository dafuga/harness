// @harness-uid u_l6s7w2r7am
import type { AuditFinding } from './types';

/** One recorded finding. The subject survives line moves; the value is the worst size allowed. */
export interface AuditBaselineEntry {
	path: string;
	rule: string;
	subject: string;
	value?: number;
}

export interface AuditBaselineFile {
	/** Digest of the entries, so an entry added by hand is refused. */
	seal: string;
	entries: AuditBaselineEntry[];
}

export interface MeasuredFinding {
	finding: AuditFinding;
	entry: AuditBaselineEntry;
}

export interface BaselineComparison {
	/** New findings, and recorded ones that grew. */
	failing: Array<MeasuredFinding & { recorded?: number }>;
	/** Recorded findings that are no worse than recorded. */
	known: AuditBaselineEntry[];
	/** Recorded entries that are fixed or improved. */
	outdated: Array<{ entry: AuditBaselineEntry; now?: AuditBaselineEntry }>;
}

export interface AuditBaselineSummary {
	known: number;
	outdated: string[];
}
