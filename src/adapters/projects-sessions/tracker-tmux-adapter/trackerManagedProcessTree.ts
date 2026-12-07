// @harness-uid u_fyf7e7kyi5
import { readFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { BoundedCommandAdapter } from '../../execution-runtimes/BoundedCommandAdapter';
import type { ManagedProcessTarget, ProcessRow, TrackedPid } from './trackerManagedProcessTree.types';

export type { ManagedProcessTarget };

const psLine =
	/^\s*(\d+)\s+(\d+)\s+(\d+)\s+(\w+\s+\w+\s+\d+\s+[\d:]+\s+\d+)\s+(.+?)\s*$/;
const readTimeoutMs = 5_000;
const termGraceMs = 1_500;
const killGraceMs = 500;
const pollMs = 50;

/** Read active processes with start times and full command strings. Null if unreadable. */
export async function readManagedProcessTable(signal: AbortSignal): Promise<ProcessRow[] | null> {
	const psArgs =
		process.platform === 'darwin'
			? ['-AEww', '-o', 'pid=,ppid=,pgid=,lstart=,command=']
			: ['-Aww', '-o', 'pid=,ppid=,pgid=,lstart=,command='];
	try {
		const out = await new BoundedCommandAdapter().checked('ps', psArgs, {
			maxBuffer: 16_000_000,
			timeoutMs: readTimeoutMs,
			env: { LC_ALL: 'C' },
			signal
		});
		const rows = out.toString('utf8').split('\n').flatMap(parseProcessRow);
		return rows.some((row) => row.pid === process.pid) ? rows : null;
	} catch {
		signal.throwIfAborted();
		return null;
	}
}

function parseProcessRow(line: string): ProcessRow[] {
	const m = psLine.exec(line);
	return m ? [{ pid: +m[1], parent: +m[2], group: +m[3], started: m[4], command: m[5] }] : [];
}

function selfAncestors(rows: readonly ProcessRow[]): Set<number> {
	const byPid = new Map(rows.map((row) => [row.pid, row]));
	const ancestors = new Set<number>();
	for (let pid: number | undefined = process.pid; pid && !ancestors.has(pid); ) {
		ancestors.add(pid);
		pid = byPid.get(pid)?.parent;
	}
	return ancestors;
}

function collectManagedTree(
	rows: readonly ProcessRow[],
	{ panePid, token, attemptDir }: ManagedProcessTarget
): TrackedPid[] {
	if (!/^[a-f0-9]{64}$/.test(token)) return [];
	const ancestors = selfAncestors(rows);
	const byPid = new Map(rows.map((row) => [row.pid, row]));
	const owned = new Map<number, ProcessRow>();
	addVerifiedRoot(rows, byPid, owned, { panePid, token, ancestors });
	addAttemptMatches(rows, owned, { token, attemptDir, ancestors });
	if (owned.size === 0) return [];
	expandDescendants(rows, owned, ancestors, panePid);
	return [...owned.values()].reverse().map(({ pid, started }) => ({ pid, started }));
}

function addVerifiedRoot(
	rows: readonly ProcessRow[],
	byPid: ReadonlyMap<number, ProcessRow>,
	owned: Map<number, ProcessRow>,
	{
		panePid,
		token,
		ancestors
	}: { panePid?: number; token: string; ancestors: ReadonlySet<number> }
) {
	if (!panePid || ancestors.has(panePid)) return;
	const root = byPid.get(panePid);
	if (!root) return;
	const matches =
		root.command.includes(token) ||
		rows.some((child) => child.parent === panePid && child.command.includes(token));
	if (matches) owned.set(root.pid, root);
}

function hasTrackerConfigEnv(row: ProcessRow, token: string): boolean {
	if (process.platform === 'darwin') {
		return (
			row.command.includes('HARNESS_TRACKER_CONFIG=') &&
			row.command.includes(`/${token}/tracker-client.json`)
		);
	}
	if (process.platform !== 'linux') return false;
	try {
		const raw = readFileSync(`/proc/${row.pid}/environ`);
		return raw.includes(`HARNESS_TRACKER_CONFIG=`) && raw.includes(`/${token}/tracker-client.json`);
	} catch {
		return false;
	}
}

function addAttemptMatches(
	rows: readonly ProcessRow[],
	owned: Map<number, ProcessRow>,
	{
		token,
		attemptDir,
		ancestors
	}: { token: string; attemptDir?: string; ancestors: ReadonlySet<number> }
) {
	const marker = new RegExp(`[/\\\\]${token}[/\\\\](?:launch\\.sh|brief\\.md)(?:[\\s"']|$)`);
	for (const row of rows) {
		if (ancestors.has(row.pid)) continue;
		if (
			marker.test(row.command) ||
			(attemptDir && row.command.includes(`${attemptDir}/`)) ||
			hasTrackerConfigEnv(row, token)
		)
			owned.set(row.pid, row);
	}
}

function addGroupMembers(
	rows: readonly ProcessRow[],
	owned: Map<number, ProcessRow>,
	ancestors: ReadonlySet<number>,
	panePid?: number
) {
	if (!panePid || !owned.has(panePid)) return;
	for (const row of rows) {
		if (!ancestors.has(row.pid) && row.group === panePid) owned.set(row.pid, row);
	}
}

function expandDescendants(
	rows: readonly ProcessRow[],
	owned: Map<number, ProcessRow>,
	ancestors: ReadonlySet<number>,
	panePid?: number
) {
	addGroupMembers(rows, owned, ancestors, panePid);
	for (let grew = true; grew; ) {
		grew = false;
		for (const row of rows) {
			if (ancestors.has(row.pid) || owned.has(row.pid) || !owned.has(row.parent)) continue;
			owned.set(row.pid, row);
			grew = true;
		}
	}
}

function mergeLiveTracked(
	rows: readonly ProcessRow[],
	tracked: readonly TrackedPid[],
	target: ManagedProcessTarget
): TrackedPid[] {
	const known = new Map(tracked.map((entry) => [`${entry.pid}:${entry.started}`, entry]));
	const ancestors = selfAncestors(rows);
	const byKey = new Map(rows.map((row) => [`${row.pid}:${row.started}`, row]));
	const owned = new Map<number, ProcessRow>();
	for (const key of known.keys()) {
		const row = byKey.get(key);
		if (row && !ancestors.has(row.pid)) owned.set(row.pid, row);
	}
	expandDescendants(rows, owned, ancestors, target.panePid);
	for (const row of owned.values()) known.set(`${row.pid}:${row.started}`, row);
	return [...known.values()].filter((entry) => byKey.has(`${entry.pid}:${entry.started}`));
}

function signalTracked(
	rows: readonly ProcessRow[],
	tracked: readonly TrackedPid[],
	stop: 'SIGTERM' | 'SIGKILL'
) {
	const live = new Set(rows.map((row) => `${row.pid}:${row.started}`));
	for (const entry of tracked) {
		if (!live.has(`${entry.pid}:${entry.started}`)) continue;
		try {
			process.kill(entry.pid, stop);
		} catch {
			// Process exited between read and signal.
		}
	}
}

async function waitForExit(
	tracked: TrackedPid[],
	target: ManagedProcessTarget,
	deadlineMs: number,
	signal: AbortSignal
): Promise<{ alive: TrackedPid[]; rows: ProcessRow[] | null }> {
	const start = Date.now();
	let current = tracked;
	for (;;) {
		const rows = await readManagedProcessTable(signal);
		if (!rows) return { alive: current, rows: null };
		current = mergeLiveTracked(rows, current, target);
		if (current.length === 0 || Date.now() - start >= deadlineMs) return { alive: current, rows };
		await delay(pollMs, undefined, { signal });
	}
}

/**
 * End only the verified OS process tree belonging to a managed attempt (`panePid` verified by
 * token plus its descendants and any orphaned attempt processes). Leaves unrelated and synthetic
 * processes untouched.
 */
export async function terminateManagedProcessTree(
	target: ManagedProcessTarget,
	signal: AbortSignal
): Promise<boolean> {
	const rows = await readManagedProcessTable(signal);
	if (!rows) return false;
	const initial = collectManagedTree(rows, target);
	if (initial.length === 0) return true;
	signalTracked(rows, initial, 'SIGTERM');
	const afterTerm = await waitForExit(initial, target, termGraceMs, signal);
	if (!afterTerm.rows) return false;
	if (afterTerm.alive.length === 0) return true;
	signalTracked(afterTerm.rows, afterTerm.alive, 'SIGKILL');
	const afterKill = await waitForExit(afterTerm.alive, target, killGraceMs, signal);
	return Boolean(afterKill.rows && afterKill.alive.length === 0);
}
