// @harness-uid u_i7c3wr6kpn
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import {
	auditBaselineFile,
	compareBaseline,
	describeEntry
} from '../src/audit/development-tooling/auditBaseline';
import type {
	AuditBaselineEntry,
	AuditBaselineFile
} from '../src/audit/development-tooling/auditBaseline.types';

const gitReadOptions = { encoding: 'utf8' as const, timeout: 30000, maxBuffer: 16 * 1024 * 1024 };

/** Entries that are new or larger than before. */
export function auditBaselineGrowth(before: AuditBaselineEntry[], after: AuditBaselineEntry[]) {
	const current = after.map((entry) => ({
		entry,
		finding: { path: entry.path, rule: entry.rule, message: entry.subject }
	}));
	return compareBaseline(before, current).failing.map(({ entry }) => describeEntry(entry));
}

/** The commit that first records the audit debt has nothing to compare with. */
export function auditBaselineGrowthSince(ref: string): string[] {
	const listed = execFileSync('git', ['ls-tree', ref, '--', auditBaselineFile], gitReadOptions);
	if (!listed.trim()) return [];
	const committed = execFileSync('git', ['show', `${ref}:${auditBaselineFile}`], gitReadOptions);
	const before = (JSON.parse(committed) as AuditBaselineFile).entries;
	const after = (JSON.parse(readFileSync(auditBaselineFile, 'utf8')) as AuditBaselineFile).entries;
	console.log(`Audit debt: ${before.length} -> ${after.length} findings.`);
	return auditBaselineGrowth(before, after);
}
