import { socketPath } from './checkUnitBroker';
import { poolCall } from './checkUnitClient';
import { spawnDetachedPool, tryReuseLocalPool } from './checkUnitPoolState';
export { withPool } from './TestFactory/checkUnitWithPool';

export async function poolStatus(root: string, head: string) {
	const body = await poolCall(root, head, 'status').catch(() => undefined);
	return body && JSON.parse(body);
}

type PoolNeed = {
	trial: boolean;
	dev: boolean;
	needPreview?: boolean;
	tree?: string;
	ephemeral?: boolean;
};

/** Returns a cleanup only for a pool that must not outlive its caller. */
export async function ensurePool(root: string, head: string, need: PoolNeed) {
	const { trial, dev, needPreview = true, tree, ephemeral } = need;
	const initial = await poolStatus(root, head);
	if (initial?.pin === head && initial.trial === trial) return undefined;
	if (await tryReuseLocalPool(socketPath(root), head, { trial, dev, needPreview, tree }))
		return undefined;
	return spawnDetachedPool(root, head, { trial, dev, ephemeral, needPreview }, () =>
		poolStatus(root, head)
	);
}
