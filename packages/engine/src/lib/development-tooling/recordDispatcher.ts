import type { DatabasePlan, DatabaseFactories, DatabaseEvent } from './recordEvents.types';
import { queue } from './recordSchema';
function queuedEvent(plan: DatabasePlan, row: Record<string, unknown>): DatabaseEvent {
	const rule = plan.triggers.find(
		(r) =>
			r.collection === row.collection &&
			r.field === row.field &&
			r.event === row.event &&
			r.factory === row.factory
	);
	if (!rule) throw Error('Pending event requires a retired rule');
	return {
		...rule,
		id: String(row.id),
		record: String(row.record),
		...(row.prior !== null ? { before: JSON.parse(String(row.prior)) } : {}),
		...(row.current_value !== null ? { after: JSON.parse(String(row.current_value)) } : {})
	};
}
export function recordDispatcher(
	plan: DatabasePlan,
	factories: DatabaseFactories,
	run: (sql: string, ...values: string[]) => Promise<Record<string, unknown>[]>
) {
	return async function dispatch(limit = 100) {
		if (!Number.isSafeInteger(limit) || limit < 1 || limit > 1000)
			throw Error('Invalid delivery limit');
		let delivered = 0;
		const failures: unknown[] = [];
		for (let attempt = 0; attempt < limit; attempt++) {
			const token = crypto.randomUUID();
			const now = Date.now();
			const [row] = await run(
				`UPDATE ${queue} SET lease=?, expires=? WHERE seq=(SELECT seq FROM ${queue} WHERE expires<=? ORDER BY seq LIMIT 1) AND expires<=? RETURNING *`,
				token,
				String(now + 60000),
				String(now),
				String(now)
			);
			if (!row) break;
			try {
				const event = queuedEvent(plan, row);
				await factories[event.factory]!(event);
				await run(`DELETE FROM ${queue} WHERE id=? AND lease=?`, event.id, token);
				delivered++;
			} catch (error) {
				// Keep the one-minute lease. A broken callback must not block other accounts.
				failures.push(error);
			}
		}
		if (failures.length) throw new AggregateError(failures, 'Record delivery failed');
		return delivered;
	};
}
