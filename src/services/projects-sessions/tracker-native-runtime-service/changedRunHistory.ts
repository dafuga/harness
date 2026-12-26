import { createHash } from 'node:crypto';
import type { TrackerSpokeOptions } from '../TrackerSpokeSyncService.types';
import { trackerMetaKeys } from '../TrackerSpokeSyncService';

const fullResendMs = 3_600_000;

/**
 * The receiver upserts runs by id, so a link only needs what changed since its last accepted
 * exchange. Everything goes again after a failed exchange (offline), when the receiver has a new
 * database id (it lost its data), and each hour (restored from a backup, which keeps its id).
 */
export function changedRunHistory(now: () => number, receiverId: () => string | null) {
	let accepted = new Map<unknown, string>();
	let receiver: string | null = null;
	let fullAt = -Infinity;
	let unconfirmed = false;
	return <Run extends { id?: unknown }>(runs: readonly Run[]) => {
		const id = receiverId();
		const full = unconfirmed || id !== receiver || now() - fullAt >= fullResendMs;
		unconfirmed = true;
		const next = new Map<unknown, string>();
		const changed = runs.filter((run) => {
			const digest = createHash('sha256').update(JSON.stringify(run)).digest('base64');
			next.set(run.id, digest);
			return full || accepted.get(run.id) !== digest;
		});
		const accept = () => {
			unconfirmed = false;
			accepted = next;
			receiver = id;
			if (full) fullAt = now();
		};
		return { changed, accept };
	};
}

export function linkRunHistory(
	now: () => number,
	store: TrackerSpokeOptions['store'],
	link: TrackerSpokeOptions['link']
) {
	const { identity } = trackerMetaKeys(link === 'peer' ? 'peer_' : '');
	return changedRunHistory(now, () => store.getMeta(identity));
}
