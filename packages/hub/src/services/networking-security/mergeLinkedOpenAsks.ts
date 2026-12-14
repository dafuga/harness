// @harness-uid u_szoskcxokx
import type { LinkedOpenAsks } from '$reports/lib/projects-sessions/hub-home/homeReads.types';

/**
 * @pure One list from computers that share a synced Tracker: a question both report is one, as
 * its newest copy, oldest question first. Counts are the most any computer saw, never a sum.
 */
export function mergeLinkedOpenAsks(reads: LinkedOpenAsks[]): LinkedOpenAsks {
	const byItem = new Map<string, LinkedOpenAsks['asks'][number]>();
	for (const ask of reads.flatMap((read) => read.asks)) {
		const known = byItem.get(ask.itemId);
		if (!known || Date.parse(ask.since) > Date.parse(known.since)) byItem.set(ask.itemId, ask);
	}
	const asks = [...byItem.values()].sort(
		(a, b) => Date.parse(a.since) - Date.parse(b.since) || a.itemId.localeCompare(b.itemId)
	);
	return {
		asks,
		total: Math.max(asks.length, ...reads.map((read) => read.total)),
		unreadable: Math.max(...reads.map((read) => read.unreadable)),
		readAt: reads.map((read) => read.readAt).sort()[0]
	};
}
