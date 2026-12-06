// @harness-uid u_r7qgepnoax
import type { TrackerModelIncident } from '../../../utils/agents-providers/trackerModelIncident.types';
import type { NativeTrackerRunReport } from './nativeTrackerCli.types';

export function formatNativeTrackerModels(
	data: NativeTrackerRunReport | TrackerModelIncident
): string {
	if ('summary' in data && 'reported_by' in data) return formatRecordedIncident(data);
	return formatRunReport(data);
}

function formatRecordedIncident(incident: TrackerModelIncident): string {
	const model = incident.effort ? `${incident.model}:${incident.effort}` : incident.model;
	const source =
		incident.run_id != null ? `${incident.computer}#${incident.run_id}` : incident.computer;
	return (
		`recorded incident: ${incident.rung} (${model}) on ${incident.kind} ` +
		`[${incident.item_id.slice(0, 6)} ${source}] by ${incident.reported_by}\n` +
		`  ${incident.summary}`
	);
}

function formatRunReport({ ladder, rows }: NativeTrackerRunReport): string {
	if (!rows.length) return '(no finished runs yet)';
	const order = (rung: string) => (ladder.includes(rung) ? ladder.indexOf(rung) : 99);
	const sorted = [...rows].sort(
		(a, b) => order(a.rung) - order(b.rung) || compareReportKinds(a.kind, b.kind)
	);
	const heading =
		'rung     kind        runs  done  fail  blkd  success  incid  redone   costed           avg cost        cost/success  avg min  nudges';
	return [
		heading,
		...sorted.map(formatRunReportRow),
		'',
		'success = done / (done + failed + rejected + timed out); blocked-on-Daniel runs are neutral.',
		'incid = recorded model quality incidents (automatic selection skips matching model+effort for that kind).',
		'Cost is an API-equivalent estimate. Costed counts runs with a saved estimate or a quote from retained usage.'
	].join('\n');
}

function compareReportKinds(a: string, b: string): number {
	if (a === b) return 0;
	if (a === '*') return -1;
	if (b === '*') return 1;
	return a.localeCompare(b);
}

function formatRunReportRow(row: NativeTrackerRunReport['rows'][number]): string {
	const usd = (value: number | null, range: [number, number] | null) => {
		if (range) return range.map((bound) => `$${bound.toFixed(2)}`).join('–');
		return value == null ? '-' : `$${value.toFixed(2)}`;
	};
	const success = row.success_rate == null ? '-' : `${Math.round(row.success_rate * 100)}%`;
	return [
		row.rung.padEnd(8),
		(row.kind === '*' ? 'ALL' : row.kind).padEnd(10),
		String(row.runs).padStart(5),
		String(row.done).padStart(5),
		String(row.failed).padStart(5),
		String(row.blocked).padStart(5),
		success.padStart(8),
		String(row.incidents ?? 0).padStart(6),
		String(row.redone).padStart(7),
		`${row.priced + (row.ranged ?? 0)}/${row.runs}`.padStart(8),
		usd(row.avg_cost_usd, row.avg_cost_range_usd).padStart(18),
		usd(row.cost_per_success_usd, row.cost_per_success_range_usd).padStart(19),
		(row.avg_minutes == null ? '-' : row.avg_minutes.toFixed(0)).padStart(8),
		String(row.idle_nudges).padStart(7)
	].join(' ');
}
