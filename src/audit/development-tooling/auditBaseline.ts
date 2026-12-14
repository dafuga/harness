// @harness-uid u_l6s7w2r7am
import type {
	AuditBaselineEntry,
	AuditBaselineFile,
	BaselineComparison,
	MeasuredFinding
} from './auditBaseline.types';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fail } from '../../core/development-tooling/errors';
import type { AuditFinding } from './types';

export const auditBaselineFile = 'harness.audit-baseline.json';
const nearLine = / (?:starting )?near line (\d+)/;

export function measureFindings(root: string, findings: AuditFinding[]): MeasuredFinding[] {
	const sources = new Map<string, string[]>();
	const lineOf = (path: string, line: number) => {
		const lines = sources.get(path) ?? readFileSync(join(root, path), 'utf8').split('\n');
		sources.set(path, lines);
		return lines[line - 1] ?? '';
	};
	return findings.map((finding) => {
		const line = nearLine.exec(finding.message)?.[1];
		const text = finding.message.replace(nearLine, '');
		const measured = / Limit is /.test(text) ? /\d+/.exec(text)?.[0] : undefined;
		const named = line && declaredName(lineOf(finding.path, Number(line)));
		const subject = named ?? (measured ? 'file' : text);
		const entry = { path: finding.path, rule: finding.rule, subject };
		return { finding, entry: measured ? { ...entry, value: Number(measured) } : entry };
	});
}

/** The same name may repeat in a file, so equal subjects are matched worst against worst. */
export function compareBaseline(
	recorded: AuditBaselineEntry[],
	current: MeasuredFinding[]
): BaselineComparison {
	const left = new Map<string, AuditBaselineEntry[]>();
	for (const entry of [...recorded].sort(worstFirst))
		left.set(keyOf(entry), [...(left.get(keyOf(entry)) ?? []), entry]);
	const matched = [...current]
		.sort((a, b) => worstFirst(a.entry, b.entry))
		.map((item) => ({ ...item, match: left.get(keyOf(item.entry))?.shift() }));
	const fits = matched.filter(({ entry, match }) => match && sizeOf(entry) <= sizeOf(match));
	return {
		failing: matched
			.filter((item) => !fits.includes(item))
			.map(({ finding, entry, match }) => ({ finding, entry, recorded: match?.value })),
		known: fits.map(({ entry }) => entry),
		outdated: [
			...fits.flatMap(({ entry, match }) =>
				match && sizeOf(entry) < sizeOf(match) ? [{ entry: match, now: entry }] : []
			),
			...[...left.values()].flat().map((entry) => ({ entry }))
		]
	};
}

export function readAuditBaseline(root: string): AuditBaselineEntry[] | undefined {
	const path = join(root, auditBaselineFile);
	if (!existsSync(path)) return undefined;
	const file = JSON.parse(readFileSync(path, 'utf8')) as AuditBaselineFile;
	if (!Array.isArray(file.entries) || file.seal !== sealOf(file.entries))
		fail(
			`${auditBaselineFile} was changed by hand. Restore it, then run harness audit . --update-baseline.`
		);
	return file.entries;
}

/** Writes the first baseline. After that, entries can only be removed or lowered. */
export function updateAuditBaseline(root: string, current: MeasuredFinding[]): number {
	const recorded = readAuditBaseline(root);
	const compared = compareBaseline(recorded ?? [], current);
	if (recorded && compared.failing.length)
		fail(
			[
				`${auditBaselineFile} can only shrink. Fix these findings first:`,
				...compared.failing.map(({ entry }) => `- ${describeEntry(entry)}`)
			].join('\n')
		);
	const entries = current.map((item) => item.entry).sort(byKey);
	const file: AuditBaselineFile = { seal: sealOf(entries), entries };
	writeFileSync(join(root, auditBaselineFile), `${JSON.stringify(file, null, '\t')}\n`);
	return entries.length;
}

export function describeEntry(entry: AuditBaselineEntry): string {
	const value = entry.value === undefined ? '' : ` (${entry.value})`;
	return `${entry.path} [${entry.rule}] ${entry.subject}${value}`;
}

function declaredName(line: string): string {
	const declared = /\b(?:function|class|def|fn|func|const|let)\s+(\w+)/.exec(line)?.[1];
	return declared ?? /(\w+)\s*(?:<[^>]*>)?\(/.exec(line)?.[1] ?? line.trim();
}

function keyOf({ path, rule, subject }: AuditBaselineEntry): string {
	return JSON.stringify([path, rule, subject]);
}

function worstFirst(a: AuditBaselineEntry, b: AuditBaselineEntry): number {
	return sizeOf(b) - sizeOf(a);
}

function sizeOf(entry: AuditBaselineEntry): number {
	return entry.value ?? 0;
}

function byKey(a: AuditBaselineEntry, b: AuditBaselineEntry): number {
	const [left, right] = [keyOf(a), keyOf(b)];
	if (left === right) return worstFirst(a, b);
	return left < right ? -1 : 1;
}

function sealOf(entries: AuditBaselineEntry[]): string {
	return createHash('sha256').update(JSON.stringify(entries)).digest('hex');
}
