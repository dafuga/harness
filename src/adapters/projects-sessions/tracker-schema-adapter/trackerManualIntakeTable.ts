// @harness-uid u_tzqekyfiyf
import type { SqliteDatabase } from '../../../core/development-tooling/sqliteTypes';

const manualEvent = `actor LIKE 'github:%' AND json_extract(fields, '$.schedule_off') IN (1, '1')`;
const newManualEvent = manualEvent
	.replaceAll(/\bactor\b/g, 'NEW.actor')
	.replaceAll(/\bfields\b/g, 'NEW.fields');

/** Manual GitHub intake operations, materialized so reads never probe the ops journal. */
export const trackerManualIntakeTable = `
CREATE TABLE IF NOT EXISTS tracker_legacy_adapter_manual(
	op_id TEXT NOT NULL,
	item_id TEXT NOT NULL,
	PRIMARY KEY(op_id, item_id)
);
DROP TRIGGER IF EXISTS tracker_legacy_adapter_manual_sync;
CREATE TRIGGER tracker_legacy_adapter_manual_sync
	AFTER INSERT ON ops
	WHEN ${newManualEvent}
BEGIN
	INSERT OR IGNORE INTO tracker_legacy_adapter_manual(op_id, item_id)
	VALUES (NEW.op_id, NEW.item_id);
END;
`;

/** Initialize the manual-intake table and backfill existing stores once. */
export function initTrackerManualIntakeTable(database: SqliteDatabase): void {
	const hadTable = Boolean(
		database
			.prepare(
				"SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'tracker_legacy_adapter_manual'"
			)
			.get()
	);
	database.exec(trackerManualIntakeTable);
	if (hadTable) return;
	database.exec(
		`INSERT OR IGNORE INTO tracker_legacy_adapter_manual(op_id, item_id)
		 SELECT op_id, item_id FROM ops WHERE ${manualEvent};`
	);
}
