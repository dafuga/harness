import { phase } from '../../src/utils/development-tooling/buildTiming';
import { socketPath } from './checkUnitBroker';
import { poolCall, runJobs } from './checkUnitClient';
import { spawnDetachedPool, tryReuseLocalPool } from './checkUnitPoolState';
import type { UnitJob, UnitSelection } from './checkUnitProtocol.types';
import { unitThread } from './checkUnitThread';

async function poolStatus(root: string, head: string) {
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
	return spawnDetachedPool(root, head, { trial, dev, ephemeral }, () => poolStatus(root, head));
}

/** A built Hub takes about a minute to prepare and then captures twice as fast. */
const builtPoolShots = 200;

function prefersDev(pending: UnitJob[], env = process.env) {
	return env.GITHUB_ACTIONS !== 'true' && pending.filter((job) => job.shot).length < builtPoolShots;
}

export async function withPool(
	root: string,
	head: string,
	pending: UnitJob[],
	options: UnitSelection & { tree?: string; ephemeral?: boolean },
	contexts: number
) {
	if (!pending.length) return [];
	const { trial = false, tree, ephemeral } = options;
	const initial = await phase('pool', () => poolStatus(root, head));
	const ready = initial?.pin === head && initial.trial === trial;
	if (!ready && !pending.some((job) => job.shot) && options.share !== 'all') {
		const worker = unitThread(root);
		try {
			return await worker.run(pending.map((job) => job.id));
		} finally {
			worker.close();
		}
	}
	const dev = options.dev ?? prefersDev(pending);
	const cleanup = ready
		? undefined
		: await phase('pool', () => ensurePool(root, head, { trial, dev, tree, ephemeral }));
	try {
		return await phase('capture', () =>
			runJobs(root, head, pending, options.share === 'all', contexts)
		);
	} finally {
		if (cleanup) await cleanup();
	}
}
