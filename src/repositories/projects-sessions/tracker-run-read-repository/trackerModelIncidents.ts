// @harness-uid u_lahmutfc24
import type { SqliteDatabase } from '../../../core/development-tooling/sqliteTypes';
import type { TrackerModelIncident } from '../../../utils/agents-providers/trackerModelIncident.types';
import type { IncidentPayload, StoredIncidentRow } from './trackerModelIncidents.types';

/** Read replicated model quality incidents directly from the Tracker operation journal. */
export function readTrackerModelIncidents(database: SqliteDatabase): TrackerModelIncident[] {
	const hasOps = database
		.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'ops'")
		.get();
	if (!hasOps) return [];
	const rows = database
		.prepare(
			`SELECT op_id AS id, item_id, node, actor, hlc,
				json_extract(fields, '$."model_incident+"') AS payload
			FROM ops
			WHERE json_type(fields, '$."model_incident+"') = 'object'
			ORDER BY hlc DESC, op_id DESC`
		)
		.all() as StoredIncidentRow[];
	return rows.flatMap(parseIncidentRow);
}

function parsePayload(raw: string): IncidentPayload | null {
	try {
		const parsed = JSON.parse(raw) as IncidentPayload | null;
		return parsed && typeof parsed === 'object' ? parsed : null;
	} catch {
		return null;
	}
}

function nonEmpty(value: string | null | undefined): string | null {
	const trimmed = value?.trim();
	return trimmed && trimmed.length > 0 ? trimmed : null;
}

function toIncident(
	row: StoredIncidentRow,
	data: IncidentPayload,
	required: { model: string; summary: string }
): TrackerModelIncident {
	return {
		id: row.id,
		item_id: row.item_id,
		run_id: typeof data.run_id === 'number' ? data.run_id : null,
		computer: nonEmpty(data.computer) ?? row.node,
		rung: nonEmpty(data.rung) ?? required.model,
		model: required.model,
		effort: nonEmpty(data.effort),
		kind: nonEmpty(data.kind) ?? 'code',
		task_type: nonEmpty(data.task_type),
		summary: required.summary,
		reported_by: nonEmpty(data.reported_by) ?? nonEmpty(row.actor) ?? row.node,
		reported_at: nonEmpty(data.reported_at) ?? ''
	};
}

function parseIncidentRow(row: StoredIncidentRow): TrackerModelIncident[] {
	const data = parsePayload(row.payload);
	const model = nonEmpty(data?.model);
	const summary = nonEmpty(data?.summary);
	return data && model && summary ? [toIncident(row, data, { model, summary })] : [];
}
