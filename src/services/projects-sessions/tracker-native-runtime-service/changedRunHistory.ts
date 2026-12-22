import { createHash } from 'node:crypto';

const fullResendMs = 3_600_000;

/**
 * The receiver upserts runs by id, so a link only needs what changed since its last accepted
 * exchange. Everything goes again each hour, in case the receiver was restored from a backup.
 */
export function changedRunHistory(now: () => number) {
	let accepted = new Map<unknown, string>();
	let fullAt = -Infinity;
	return <Run extends { id?: unknown }>(runs: readonly Run[]) => {
		const full = now() - fullAt >= fullResendMs;
		const next = new Map<unknown, string>();
		const changed = runs.filter((run) => {
			const digest = createHash('sha256').update(JSON.stringify(run)).digest('base64');
			next.set(run.id, digest);
			return full || accepted.get(run.id) !== digest;
		});
		const accept = () => {
			accepted = next;
			if (full) fullAt = now();
		};
		return { changed, accept };
	};
}
