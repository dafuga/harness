// @harness-uid u_fyf7e7kyi5
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { runBoundedCommand } from '../../execution-runtimes/BoundedCommandAdapter';
import {
	processDescendants,
	signalProcesses,
	type Descendants,
	type TrackedProcess
} from '../../../utils/development-tooling/processDescendants';
import type { CommandProcessRow, ManagedRunReceiptHint } from './trackerFinishedRunProcesses.types';
import {
	canSignalProcess,
	matchProcRunToken,
	terminateWorkerRunProcesses
} from './trackerRunProcessMatch';

export type { ManagedRunReceiptHint };

const psTimeoutMs = 5_000;
const psRowPattern =
	/^\s*(\d+)\s+(\d+)\s+(\d+)\s+([A-Z][a-z]{2}\s+[A-Z][a-z]{2}\s+\d{1,2}\s+\d{2}:\d{2}:\d{2}\s+\d{4})\s+(.*)$/;

function canSignal(pid: number): boolean {
	if (!Number.isSafeInteger(pid) || pid <= 1 || pid === process.pid) return false;
	try {
		process.kill(pid, 0);
		return true;
	} catch {
		return false;
	}
}

async function provenAlive(tracked: Descendants): Promise<TrackedProcess[]> {
	const rows = await tracked.alive();
	return (rows ?? [])
		.filter((row) => row.proven && canSignal(row.pid))
		.map(({ pid, started }) => ({ pid, started }));
}

/** Snapshot a pane leader's process tree before tmux closes it so PID reuse cannot match later. */
export async function snapshotPaneTree(pid: number): Promise<Descendants | null> {
	if (!canSignal(pid)) return null;
	const tracked = processDescendants(pid);
	const initial = await provenAlive(tracked);
	return initial.length > 0 ? tracked : null;
}

/** Terminate every surviving process in a previously snapshotted tree (SIGTERM then SIGKILL). */
export async function terminateTrackedTree(tracked: Descendants): Promise<void> {
	const alive = await provenAlive(tracked);
	if (!alive.length) return;
	await signalProcesses(alive, 'SIGTERM');
	await delay(250);
	const stubborn = await provenAlive(tracked);
	if (stubborn.length) await signalProcesses(stubborn, 'SIGKILL');
}

async function processCommandTable(): Promise<CommandProcessRow[] | null> {
	try {
		const result = await runBoundedCommand('ps', ['-Aww', '-o', 'pid=,ppid=,pgid=,lstart=,args='], {
			maxBuffer: 16_000_000,
			timeoutMs: psTimeoutMs,
			env: { LC_ALL: 'C' }
		});
		if (result.code !== 0) return null;
		const rows = result.stdout.toString('utf8').split('\n').flatMap(parseCommandRow);
		return rows.some((row) => row.pid === process.pid) ? rows : null;
	} catch {
		return null;
	}
}

function parseCommandRow(line: string): CommandProcessRow[] {
	const match = psRowPattern.exec(line);
	if (!match) return [];
	return [
		{
			pid: Number(match[1]),
			parent: Number(match[2]),
			group: Number(match[3]),
			started: match[4],
			args: match[5]
		}
	];
}

function escapeRegExp(value: string): string {
	return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchedTokensByRoot(
	directories: readonly string[],
	rows: readonly CommandProcessRow[]
): Map<string, number[]> {
	const prefixes = [...new Set(directories.map((dir) => escapeRegExp(dir.replace(/\/+$/, ''))))];
	const joined = prefixes.join('|');
	const argsPattern = new RegExp(
		`(?:${joined})/([a-f0-9]{64})/(?:launch\\.sh|brief\\.md)(?:\\s|$|["'])`
	);
	const envPattern = new RegExp(`^(?:${joined})/([a-f0-9]{64})/(?:hygiene|client\\.json)$`);
	const cwdPattern = new RegExp(`^(?:${joined})/([a-f0-9]{64})(?:/|$)`);
	const byToken = new Map<string, number[]>();
	for (const row of rows) {
		if (!canSignalProcess(row.pid)) continue;
		const token =
			argsPattern.exec(row.args)?.[1] ?? matchProcRunToken(row.pid, envPattern, cwdPattern);
		if (!token) continue;
		const list = byToken.get(token) ?? [];
		list.push(row.pid);
		byToken.set(token, list);
	}
	return byToken;
}

function readReceiptHint(directory: string, token: string): ManagedRunReceiptHint | undefined {
	try {
		const raw = JSON.parse(readFileSync(join(directory, token, 'receipt.json'), 'utf8')) as Record<
			string,
			unknown
		>;
		if (
			typeof raw.runId === 'number' &&
			typeof raw.itemId === 'string' &&
			typeof raw.tmux === 'string'
		)
			return { runId: raw.runId, itemId: raw.itemId, tmux: raw.tmux };
	} catch {
		// Receipt may already have been pruned; fall back to token lookup.
	}
	return undefined;
}

async function collectTokenTargets(
	roots: readonly number[],
	rows: readonly CommandProcessRow[]
): Promise<TrackedProcess[]> {
	const tableReader = async () => [...rows];
	const unique = new Map<number, TrackedProcess>();
	for (const root of roots) {
		const alive = await provenAlive(processDescendants(root, tableReader));
		for (const item of alive) unique.set(item.pid, item);
	}
	return [...unique.values()];
}

/** Terminate any surviving descendants or run-directory processes for a finishing worker. */
export async function terminateRunProcesses(options: {
	runDir: string;
	hygieneDir: string;
	worker: number;
	tracked?: Descendants;
}): Promise<void> {
	await terminateWorkerRunProcesses(options, await processCommandTable());
}

/** Sweep orphaned agent processes (sh parent, agent, and children) whose managed run finished. */
export async function sweepFinishedRunProcesses(
	directory: string,
	isFinishedRun: (token: string, receipt?: ManagedRunReceiptHint) => boolean,
	signal: AbortSignal,
	aliases: readonly string[] = []
): Promise<number> {
	signal.throwIfAborted();
	const rows = await processCommandTable();
	if (!rows) return 0;
	const byToken = matchedTokensByRoot([directory, ...aliases], rows);
	const targets = new Map<number, TrackedProcess>();
	for (const [token, roots] of byToken) {
		signal.throwIfAborted();
		if (!isFinishedRun(token, readReceiptHint(directory, token))) continue;
		for (const item of await collectTokenTargets(roots, rows)) targets.set(item.pid, item);
	}
	const victims = [...targets.values()];
	if (!victims.length) return 0;
	await signalProcesses(victims, 'SIGTERM');
	await delay(250);
	const stubborn = victims.filter((item) => canSignal(item.pid));
	if (stubborn.length) await signalProcesses(stubborn, 'SIGKILL');
	return victims.length;
}
