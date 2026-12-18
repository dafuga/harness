import { nextTrackerClock } from '../../../../../../src/utils/projects-sessions/nextTrackerClock';
import { availablePeers, alreadyStarted, startable } from './startPermits';
import type { JobInput, JobStore } from './jobFence.types';

/** Only assign unpinned intents. Publish each choice through the same journal the spokes pull. */
export function placeStarts(store: JobStore) {
	store.jobs.run('starts', (sql, now) => {
		const peers = availablePeers(sql, now);
		if (!peers.length) return;
		const rows = sql
			.exec<{ id: string; state: string }>(
				`SELECT id,state FROM items
 WHERE json_type(state,'$.auto')='text'
 AND coalesce(json_extract(state,'$.launch_target'),'auto')='auto'
 AND coalesce(json_extract(state,'$.computer'),'auto')='auto'
 ORDER BY id`
			)
			.toArray();
		let floor =
			sql.exec<{ hlc: string }>('SELECT hlc FROM ops ORDER BY hlc DESC LIMIT 1').toArray()[0]
				?.hlc ?? null;
		const operations = [];
		for (const { id, state } of rows) {
			const item = JSON.parse(state) as JobInput;
			if (!startable(item, now) || alreadyStarted(sql, id, String(item.auto))) continue;
			floor = nextTrackerClock(store.node, now, floor);
			const target: string = peers[operations.length % peers.length];
			operations.push({
				item_id: id,
				node: store.node,
				op_id: floor,
				hlc: floor,
				fields: { launch_target: target }
			});
			if (operations.length >= 100) break;
		}
		if (operations.length) store.applyOps(operations);
	});
}
