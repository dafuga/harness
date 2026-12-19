import { z } from 'zod';

const pairing = z.object({ id: z.uuid(), code: z.string().regex(/^\d{6}$/), expiresAt: z.int() });
const request = pairing.extend({
	node: z.literal('claude-cloud'),
	pairUntil: z.int(),
	status: z.enum(['pending', 'approved'])
});

/** Project only the pairing fields the authenticated device needs. */
export function projectRequests(rows: unknown[], now: number) {
	return request
		.array()
		.parse(rows)
		.filter((row) => row.expiresAt > now && (row.status === 'approved' || row.pairUntil > now));
}

/** No signature, session, or caller-provided trust flag enters the decision intent. */
export function VaultFactory(action: 'approve' | 'deny', body: unknown, now: number) {
	const parsed = pairing.safeParse(body);
	if (!parsed.success || parsed.data.expiresAt <= now) return null;
	return { action, ...parsed.data };
}
