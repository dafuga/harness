// @harness-uid u_tzqekyfiyf
import type { SqliteDatabase } from '../../../core/development-tooling/sqliteTypes';

const areaEvent = `json_type(fields,'$.area_claim') IS NOT NULL OR json_type(fields,'$.area_release') IS NOT NULL
 OR json_type(fields,'$.area_stop_idle') IS NOT NULL OR json_extract(fields,'$.status') IN ('blocked','done','ignored')
 OR json_extract(fields,'$.deleted')=1`;
const newAreaEvent = areaEvent.replaceAll(/\bfields\b/g, 'NEW.fields');
const endedAreaEvent = areaEvent.replaceAll(/\bfields\b/g, 'e.fields');
const claimEnded = `json_type(e.fields,'$.area_claim') IS NOT NULL OR json_extract(e.fields,'$.status') IN ('blocked','done','ignored')
 OR json_extract(e.fields,'$.deleted')=1 OR (json_type(e.fields,'$.area_stop_idle')='text'
 AND e.node=json_extract(g.fields,'$.area_claim.node') AND (json_extract(g.fields,'$.area_claim.token') GLOB 'manual:*'
 OR json_extract(g.fields,'$.area_claim.token')=json_extract(e.fields,'$.area_stop_idle')))
 OR (e.node=json_extract(g.fields,'$.area_claim.node')
 AND json_extract(e.fields,'$.area_release')=json_extract(g.fields,'$.area_claim.token')
 AND json_extract(e.fields,'$.area_attempt')=json_extract(g.fields,'$.area_claim.attempt'))`;
const liveClaimsSql = (filter: string) => `
 SELECT g.item_id, json_extract(g.fields,'$.area_claim.label')
 FROM ops g INDEXED BY ops_tracker_grants
 WHERE ${filter}json_type(g.fields,'$.area_claim')='object' AND NOT EXISTS (
 SELECT 1 FROM ops e INDEXED BY ops_tracker_area
 WHERE e.item_id=g.item_id AND e.hlc>g.hlc AND (${endedAreaEvent}) AND (${claimEnded}))
 ORDER BY g.hlc ASC`;

/** Live claim read model, materialized in SQLite and kept exact across out-of-order sync ops. */
export const trackerAreaProjection = `
CREATE INDEX IF NOT EXISTS ops_tracker_area ON ops(item_id,hlc) WHERE ${areaEvent};
CREATE INDEX IF NOT EXISTS ops_tracker_grants ON ops(item_id,hlc) WHERE json_type(fields,'$.area_claim')='object';
CREATE INDEX IF NOT EXISTS ops_tracker_item_clock ON ops(item_id,hlc);
CREATE TABLE IF NOT EXISTS tracker_item_area_labels(
 item_id TEXT PRIMARY KEY,
 area_claim TEXT
);
DROP VIEW IF EXISTS tracker_item_areas;
CREATE VIEW tracker_item_areas AS
 SELECT item_id AS area_item_id, area_claim FROM tracker_item_area_labels;
DROP TRIGGER IF EXISTS tracker_item_area_labels_sync;
CREATE TRIGGER tracker_item_area_labels_sync
 AFTER INSERT ON ops
 WHEN ${newAreaEvent}
BEGIN
 DELETE FROM tracker_item_area_labels WHERE item_id = NEW.item_id;
 INSERT OR REPLACE INTO tracker_item_area_labels(item_id, area_claim)
 ${liveClaimsSql('g.item_id = NEW.item_id AND ')};
END;
`;

/** Initialize the area-claim projection and backfill existing stores once. */
export function initTrackerAreaProjection(database: SqliteDatabase): void {
	const hadTable = Boolean(
		database
			.prepare(
				"SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'tracker_item_area_labels'"
			)
			.get()
	);
	database.exec(trackerAreaProjection);
	if (hadTable) return;
	database.exec(
		`DELETE FROM tracker_item_area_labels;
		 INSERT OR REPLACE INTO tracker_item_area_labels(item_id, area_claim)
		 ${liveClaimsSql('')};`
	);
}
