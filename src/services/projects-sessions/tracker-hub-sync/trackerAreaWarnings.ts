// @harness-uid u_jkomno4o5u
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import type { TrackerAreaClaim as Claim, Owner } from './trackerAreaClaim.types';

/** A directory covers its descendants. Case aliases on Mac must also conflict. */
export function areaIntersects(left: string, right: string): boolean {
	const a = left.normalize('NFC').toLowerCase();
	const b = right.normalize('NFC').toLowerCase();
	return a === '.' || b === '.' || a === b || a.startsWith(b + '/') || b.startsWith(a + '/');
}

export function overlapping(owners: Owner[], areas: string[]) {
	return owners.filter((owner) =>
		(JSON.parse(owner.areas) as string[]).some((held) =>
			areas.some((area) => areaIntersects(held, area))
		)
	);
}

export function named(owners: Owner[]) {
	return owners.map(({ id, node }) => id + ' on ' + node).join(', ');
}

export function overlapWarnings(store: TrackerPersistenceService, req: Claim, others: Owner[]) {
	const near = overlapping(others, req.inferred ?? []);
	const silent = undeclaredRuns(store, req);
	const warnings: string[] = [];
	if (near.length)
		warnings.push(
			'Possible overlap: paths mentioned here fall in areas declared by ' + named(near)
		);
	if (silent.length)
		warnings.push(
			'Live runs on this project declared no areas: ' +
				listed(silent) +
				'. Overlap with them cannot be checked'
		);
	return warnings;
}

function listed(ids: string[]) {
	return ids.slice(0, 5).join(', ') + (ids.length > 5 ? ` and ${ids.length - 5} more` : '');
}

// A live run without a claim declared nothing, so its edits cannot be compared.
function undeclaredRuns(store: TrackerPersistenceService, req: Claim) {
	if (!req.project) return [];
	const live = `WITH live AS (
	  SELECT item_id,project FROM runs WHERE state IN ('queued','running','observed','verifying')
	  UNION ALL SELECT item_id,project FROM remote_runs WHERE state IN ('queued','running','observed','verifying')
	) SELECT DISTINCT i.id FROM live r JOIN items i ON i.id=r.item_id
	WHERE lower(coalesce(r.project,i.project,i.agent,''))=lower(?) AND i.id != ?
	AND i.status IN ('open','in_progress') AND i.deleted=0
	AND NOT EXISTS (SELECT 1 FROM tracker_area_claims c WHERE c.id=i.id)`;
	const rows = store.database.prepare(live).all(req.project, req.id) as { id: string }[];
	return rows.map(({ id }) => id);
}
