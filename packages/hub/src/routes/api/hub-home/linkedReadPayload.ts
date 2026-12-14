import { z } from 'zod';
import type { LinkedOpenAsks } from '$reports/lib/projects-sessions/hub-home/homeReads.types';
import { openAskPayload } from './homePayload';

const openAsksRead = z.object({
	readAt: z.string().datetime(),
	total: z.number().int().min(0).max(100000),
	asks: z.array(z.unknown()).max(100)
});
const unavailable = z.object({ status: z.literal('unavailable') });

/**
 * A linked computer's open questions, read as untrusted. Null when it could not read its Tracker.
 * A question this Hub cannot read is counted and the rest stay.
 */
export function parseLinkedOpenAsks(value: unknown): LinkedOpenAsks | null {
	if (unavailable.safeParse(value).success) return null;
	const { asks: rows, readAt, total } = openAsksRead.parse(value);
	const asks = rows.flatMap((row) => openAskPayload.safeParse(row).data ?? []);
	return { asks, readAt, total, unreadable: rows.length - asks.length };
}
