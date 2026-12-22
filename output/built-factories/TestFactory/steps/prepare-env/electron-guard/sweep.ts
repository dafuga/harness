import { electronRoots, limits, total, tree, type Lease, type Proc } from './policy';

export interface Stop {
	pid: number;
	pids: number[];
	item: string;
	reason: string;
}
export interface SweepMemory {
	unmanagedSince: Map<number, number>;
}

export function sweepElectron(input: {
	processes: Proc[];
	footprints: Map<number, number>;
	lease: Lease | null;
	alive: (pid: number) => boolean;
	memory: SweepMemory;
	now: number;
}): Stop[] {
	const { processes, lease, memory, now } = input;
	const managed = lease?.supervisorPid && input.alive(lease.supervisorPid);
	const owned = managed ? tree(processes, lease.supervisorPid!) : [];
	const roots = electronRoots(processes);
	for (const pid of memory.unmanagedSince.keys())
		if (!roots.some((p) => p.pid === pid)) memory.unmanagedSince.delete(pid);
	return roots.flatMap((root) => {
		const pids = tree(processes, root.pid);
		const mine = owned.includes(root.pid) ? lease : null;
		const reason = verdict({ ...input, root, mib: total(pids, input.footprints), mine, now });
		const item = (mine ?? lease)?.item ?? 'unknown';
		return reason ? [{ pid: root.pid, pids, item: mine ? item : 'unknown', reason }] : [];
	});
}

function verdict(input: {
	root: Proc;
	mib: number;
	mine: Lease | null;
	alive: (pid: number) => boolean;
	memory: SweepMemory;
	now: number;
}): string | null {
	const { root, mib, mine, memory, now } = input;
	if (mib > limits.electronMiB) return `over ${limits.electronMiB} MiB (${Math.round(mib)} MiB)`;
	if (!mine) {
		const since = memory.unmanagedSince.get(root.pid) ?? now;
		memory.unmanagedSince.set(root.pid, since);
		return now - since >= limits.orphanMs ? 'no live helper owns it (orphaned)' : null;
	}
	const ownerGone = !mine.owner || !input.alive(mine.owner.pid);
	if (mine.kind === 'preview' && ownerGone && now - mine.startedAt > limits.previewMs)
		return 'preview open over 2 hours with no live owner session';
	return null;
}

export interface LowMemory {
	since: number | null;
	alertedAt: number | null;
}

/** True once memory has stayed low for two minutes, then at most hourly. */
export function lowMemoryDue(state: LowMemory, low: boolean, now: number): boolean {
	if (!low) {
		state.since = null;
		return false;
	}
	state.since ??= now;
	if (now - state.since < limits.lowMemoryMs) return false;
	if (state.alertedAt !== null && now - state.alertedAt < limits.alertEveryMs) return false;
	state.alertedAt = now;
	return true;
}

/** The biggest memory groups. A group is a coalition: what macOS pauses and Force Quit ends. */
export function largestGroups(
	processes: Proc[],
	footprints: Map<number, number>,
	groupOf: (pid: number) => string
): { name: string; mib: number; count: number; shared: boolean }[] {
	const groups = new Map<string, Proc[]>();
	for (const p of processes) {
		const id = groupOf(p.pid);
		groups.set(id, [...(groups.get(id) ?? []), p]);
	}
	return [...groups.values()]
		.map((members) => {
			const shared = members.some((p) => /(^|\/)tmux(\s|:|$)/.test(p.command));
			const top = members.reduce((a, b) =>
				(footprints.get(b.pid) ?? 0) > (footprints.get(a.pid) ?? 0) ? b : a
			);
			const name = shared ? 'tmux (all sessions)' : top.command.split(/\s+-/)[0].slice(-60);
			return { name, shared, count: members.length, mib: total(members.map((p) => p.pid), footprints) };
		})
		.sort((a, b) => b.mib - a.mib);
}
