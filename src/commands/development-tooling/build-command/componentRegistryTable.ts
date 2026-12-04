// @harness-uid u_kw7hf3onif
import type { PlanMark, RegistryRow } from './componentRegistry.types';
import { shortCommit } from '../../../../packages/reports/src/helpers/strings/shortCommit';

function age(at: string, now: number) {
	const minutes = Math.max(0, Math.floor((now - Date.parse(at)) / 60_000));
	const hours = Math.floor(minutes / 60);
	if (hours >= 24) return `${Math.floor(hours / 24)}d ${hours % 24}h`;
	return hours ? `${hours}h ${minutes % 60}m` : `${minutes}m`;
}

/** A pin in words: the branch and the short commit. */
const pin = (row: { branch?: string; commit?: string }) =>
	[row.branch, row.commit && shortCommit(row.commit)].filter(Boolean).join('@') || '-';

function table(head: string[], cells: string[][]) {
	const widths = head.map((word, at) =>
		Math.max(word.length, ...cells.map((row) => row[at].length))
	);
	const line = (row: string[]) =>
		row
			.map((cell, at) => cell.padEnd(widths[at]))
			.join(' | ')
			.trimEnd();
	const rule = widths.map((width) => '-'.repeat(width)).join('-|-');
	return [line(head), rule, ...cells.map(line)].join('\n');
}

/** Pure: the list as a table: component, owner, status, pin and age, one line a component. */
export function registryTable(rows: RegistryRow[], now: number): string {
	if (!rows.length) return 'The shared-component list holds no components.';
	const cells = [...rows]
		.sort((left, right) => left.component.localeCompare(right.component))
		.map((row) => [row.component, row.owner, row.status, pin(row), age(row.at, now)]);
	return table(['component', 'owner', 'status', 'branch/commit', 'age'], cells);
}

/** Pure: a plan's marks as a table: every part, what it is on the list, and who builds it. */
export function marksTable(marks: PlanMark[]): string {
	const cells = marks.map((row) => [
		...[row.part, row.mark, row.component ?? '-', row.owner ?? '-', pin(row)]
	]);
	return table(['part', 'mark', 'component', 'built by', 'pin'], cells);
}
