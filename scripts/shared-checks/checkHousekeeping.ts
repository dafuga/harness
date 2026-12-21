// @harness-uid u_sbz3zzk4fx
import { alertStalledQueue } from './checkProgressAlert';
import { listCheckProcesses, orphanedCheckClients } from './checkOrphans';
import { sweepHarnessScratch } from './checkScratchSweep';
import type { CheckHousekeepingDependencies } from './sharedCheck.types';

const scratchSweepEveryMs = 30 * 60_000;

/**
 * Chores for every waiting client (any of them may be the worker): stop orphaned
 * clients on this host, and raise the no-progress alert. Reports when this client
 * itself has lost its caller.
 */
export function checkHousekeeping(deps: CheckHousekeepingDependencies) {
	const now = deps.now ?? Date.now;
	const waitingSince = now();
	let next = 0;
	let nextSweep = 0;
	return async (): Promise<'orphaned' | undefined> => {
		if (now() < next) return undefined;
		next = now() + (deps.everyMs ?? 60_000);
		if (sweepOrphans(deps)) return 'orphaned';
		if (!deps.item && now() >= nextSweep) {
			nextSweep = now() + scratchSweepEveryMs;
			sweepHarnessScratch({ apply: true, uid: deps.uid, nowMs: now() });
		}
		if (deps.item)
			await alertStalledQueue({
				home: deps.home,
				item: deps.item,
				waitingSince,
				now: now(),
				alert: deps.alert
			}).catch(() => false);
		return undefined;
	};
}

/** Stops every other orphaned client and reports whether this one is orphaned too. */
function sweepOrphans(deps: CheckHousekeepingDependencies): boolean {
	const self = deps.pid ?? process.pid;
	const table = (deps.processes ?? listCheckProcesses)();
	const orphans = orphanedCheckClients(table, deps.uid ?? process.getuid?.() ?? -1);
	const kill = deps.kill ?? ((pid: number) => process.kill(pid, 'SIGTERM'));
	for (const pid of orphans) {
		if (pid === self) continue;
		try {
			kill(pid);
			console.error(`Stopped orphaned shared check client ${pid} (its caller is gone).`);
		} catch {
			// It already exited.
		}
	}
	return orphans.includes(self);
}
