import { saveRows } from './checkUnitEvents';
import { phase } from '../../../src/utils/development-tooling/buildTiming';
import { runJobs } from '../checkUnitClient';
import type { UnitJob, UnitSelection } from '../checkUnitProtocol.types';
import { unitThread } from '../checkUnitThread';
import { ensurePool, poolStatus } from '../checkUnitPoolRun';
import { socketPath } from '../checkUnitBroker';
import { poolRoot, previewParts, timedPreviews } from './warmPool';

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
			const rows = await worker.run(pending.map((job) => job.id));
			saveRows(rows);
			return rows;
		} finally {
			worker.close();
		}
	}
	const dev = options.dev ?? prefersDev(pending);
	const parts = dev ? previewParts(pending, options.design) : undefined;
	const cleanup = ready
		? undefined
		: await phase('pool', () =>
				ensurePool(root, head, { trial, dev, tree, ephemeral, needPreview: !parts })
			);
	if (pending.some((job) => job.shot?.kind === 'component'))
		await phase('pool', () => timedPreviews(poolRoot(root, socketPath(root)), parts));
	try {
		return await phase('capture', () =>
			runJobs(root, head, pending, options.share === 'all', contexts)
		);
	} finally {
		if (cleanup) await cleanup();
	}
}
