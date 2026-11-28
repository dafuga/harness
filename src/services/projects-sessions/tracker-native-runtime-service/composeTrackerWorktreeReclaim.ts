// @harness-uid u_litwjr3m2r
import { join } from 'node:path';
import {
	readTrackerAttemptReceipt,
	reclaimTrackerWorktree,
	trackerAttemptCheckouts
} from '../../../adapters/projects-sessions/tracker-tmux-adapter/trackerWorktreeReclaim';
import type { TrackerRemoteCache } from '../../../adapters/projects-sessions/tracker-tmux-adapter/trackerWorktreeReclaim.types';
import { controlledTrackerExecutable } from '../../../adapters/projects-sessions/tracker-host-process-adapter/trackerHostCommand';
import { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerRunReadRepository } from '../../../repositories/projects-sessions/TrackerRunReadRepository';
import { trackerWorktreeHold } from '../../../utils/projects-sessions/trackerWorktreeRetention';
import { attemptKey } from '../../agents-providers/tracker-dispatcher-service/launchEligibility';
import type { TrackerRunReceipt } from '../../agents-providers/TrackerDispatcherService.types';
import type { TrackerNativeRuntimeOptions } from '../TrackerNativeRuntimeService.types';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import type { TrackerWorktreeSweep } from './composeTrackerWorktreeReclaim.types';

const interval = 10 * 60_000;
// Git reads of a large checkout are slow, so a backlog is worked through over several passes.
const inspectionsPerPass = 20;

/** Each node reclaims the finished attempt checkouts of its own managed launcher. */
export function composeTrackerWorktreeReclaim(
	store: TrackerPersistenceService,
	options: TrackerNativeRuntimeOptions
): ((signal: AbortSignal) => Promise<void>) | undefined {
	const launch = options.hostEffects?.launch;
	if (!launch || !('managed' in launch)) return undefined;
	const { stateDirectory, tmux } = launch.managed;
	const { now = Date.now } = options;
	const sweep: TrackerWorktreeSweep = {
		store,
		now,
		stateDirectory,
		tmux,
		graceHours: launch.worktreeGraceHours ?? 24,
		repositories: [...new Set(Object.values(launch.repositories).map(({ repo }) => repo))],
		cursor: ''
	};
	let next = 0;
	return async (signal) => {
		if (now() < next) return;
		next = now() + interval;
		await sweepWorktrees(sweep, signal);
	};
}

async function sweepWorktrees(sweep: TrackerWorktreeSweep, signal: AbortSignal) {
	const released = releasedAttempts(sweep);
	// Resume after the last inspected attempt, so kept checkouts cannot starve later ones.
	const start = released.findIndex(({ token }) => token > sweep.cursor);
	const ordered = start < 0 ? released : [...released.slice(start), ...released.slice(0, start)];
	const remotes: TrackerRemoteCache = new Map();
	const executable = controlledTrackerExecutable(sweep.tmux);
	for (const { token, receipt } of ordered.slice(0, inspectionsPerPass)) {
		signal.throwIfAborted();
		sweep.cursor = token;
		const path = join(sweep.stateDirectory, token);
		try {
			// Reread each time: a note written during a long pass must still hold its checkout.
			if (!releasedAttempts(sweep).some((attempt) => attempt.token === token)) continue;
			const kept = await reclaimTrackerWorktree(
				{ path, repositories: sweep.repositories, remotes },
				{ tmux: executable, receipt },
				signal
			);
			if (!kept) console.log(`tracker: removed the finished worktree of ${receipt.tmux}`);
		} catch (error) {
			if (signal.aborted) throw error;
			console.error(`tracker: kept the worktree of ${receipt.tmux}; it could not be checked`);
		}
	}
}

/** Checkouts whose run and tracker notes allow removal. Git decides the rest. */
function releasedAttempts({ store, now, stateDirectory, graceHours }: TrackerWorktreeSweep) {
	const checkouts = trackerAttemptCheckouts(stateDirectory);
	if (!checkouts.length) return [];
	const runs = new Map(
		new TrackerRunReadRepository(store.database, store.node)
			.finished()
			.filter((run) => run.node === store.node)
			.map((run) => [run.id, run])
	);
	const items = new TrackerItemReadRepository(store.database, now).list({
		status: 'all',
		limit: -1
	});
	const at = { now: now(), graceHours };
	return checkouts.flatMap((token) => {
		const receipt = readTrackerAttemptReceipt(stateDirectory, token, store.node);
		const run = receipt && runs.get(receipt.runId);
		if (!receipt || !run || attemptKey(run as TrackerRunReceipt) !== receipt.key) return [];
		return trackerWorktreeHold({ token, run }, items, at) ? [] : [{ token, receipt }];
	});
}
