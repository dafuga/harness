// @harness-uid u_gvqtr5mdwv
import { z } from 'zod';
import { submittedTitleSql } from '../../../repositories/projects-sessions/tracker-operation-repository/localTrackerOperation';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { recordWatchdogAlert } from '../tracker-native-runtime-service/trackerHostWatchdogAlerts';
import {
	hasDuplicateOverride,
	linkedItems,
	proposeTrackerMerge
} from './periodicTrackerDuplicateReview';

const refusal = z.object({
	code: z.literal('open_duplicate'),
	matches: z.array(z.object({ id: z.string(), status: z.string(), score: z.number() })).min(1)
});

/** Preserve the CLI's duplicate exit and the identity of the original goal in the CoS inbox. */
export async function reportDuplicateAdd(
	response: Promise<Response>,
	store: TrackerPersistenceService,
	now: () => number
) {
	const result = await response;
	if (result.status !== 409) return result;
	const match = refusal.safeParse(await result.clone().json());
	if (!match.success) return result;
	const ids = match.data.matches.map(({ id }) => id);
	const reason =
		ids.length === 1 && match.data.matches[0].status !== 'done' && match.data.matches[0].score === 1
			? `Duplicate add linked to open Tracker item ${ids[0]}. Continue the goal on that item.`
			: 'Possible duplicate add. Review Tracker items ' + ids.join(', ');
	recordWatchdogAlert(
		store,
		{
			itemId: ids[0],
			key: 'duplicate-add:' + ids[0],
			kind: 'cos-message',
			reason,
			identity: ids.join(',')
		},
		now()
	);
	return result;
}

/** Two disconnected computers can both accept the same goal. Link their already-created items
 * after the journals meet, without deleting either computer's work or moving its ownership. */
export function reviewIncomingAdds(
	store: TrackerPersistenceService,
	ids: string[],
	now: () => number
) {
	if (!ids.length) return;
	const active = store.database
		.prepare(`SELECT other.id, other.notes, other.parent FROM items incoming JOIN items other
		ON lower(trim(${submittedTitleSql('other')}))=lower(trim(${submittedTitleSql('incoming')}))
		WHERE coalesce(lower(other.project),lower(other.agent),'')=coalesce(lower(incoming.project),lower(incoming.agent),'')
		AND incoming.id=? AND incoming.deleted=0 AND incoming.status IN ('open','in_progress','blocked')
		AND other.deleted=0 AND other.status IN ('open','in_progress','blocked')
		ORDER BY coalesce(other.created_at,''),other.id`);
	for (const id of ids) {
		const matches = (
			active.all(id) as { id: string; notes: string | null; parent: string | null }[]
		).filter(({ notes }) => !hasDuplicateOverride(notes));
		if (matches.length < 2) continue;
		const [original] = matches;
		for (const duplicate of matches.slice(1)) {
			if (!linkedItems(original, duplicate))
				proposeTrackerMerge(
					store,
					{ itemId: duplicate.id, originalId: original.id, key: 'duplicate-fleet:' + duplicate.id },
					now()
				);
		}
	}
}
