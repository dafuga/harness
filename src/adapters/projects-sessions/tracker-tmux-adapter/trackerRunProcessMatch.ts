// @harness-uid u_fyf7e7kyi5
import { readFileSync, readlinkSync, realpathSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import {
	signalProcesses,
	type Descendants,
	type TrackedProcess
} from '../../../utils/development-tooling/processDescendants';
import type { CommandProcessRow } from './trackerFinishedRunProcesses.types';

const trackedEnvPrefixes = ['HARNESS_TRACKER_HYGIENE=', 'HARNESS_TRACKER_CONFIG='];
const hygieneFinishPattern = /\bhygiene\s+_finish\b/;

export function canSignalProcess(pid: number): boolean {
	if (!Number.isSafeInteger(pid) || pid <= 1 || pid === process.pid) return false;
	try {
		process.kill(pid, 0);
		return true;
	} catch {
		return false;
	}
}

function readTrackedEnvValues(pid: number): string[] {
	try {
		const raw = readFileSync(`/proc/${pid}/environ`, 'utf8');
		const values: string[] = [];
		for (const entry of raw.split('\0')) {
			const prefix = trackedEnvPrefixes.find((name) => entry.startsWith(name));
			if (prefix) values.push(entry.slice(prefix.length));
		}
		return values;
	} catch {
		return [];
	}
}

function readProcCwd(pid: number): string | undefined {
	try {
		return readlinkSync(`/proc/${pid}/cwd`);
	} catch {
		return undefined;
	}
}

/** Match a Linux process to a 64-hex managed run token via its inherited tracker env or cwd. */
export function matchProcRunToken(
	pid: number,
	envPattern: RegExp,
	cwdPattern: RegExp
): string | undefined {
	if (process.platform !== 'linux') return undefined;
	for (const value of readTrackedEnvValues(pid)) {
		const match = envPattern.exec(value);
		if (match) return match[1];
	}
	const cwd = readProcCwd(pid);
	return cwd ? cwdPattern.exec(cwd)?.[1] : undefined;
}

function canonicalDirectories(directories: readonly string[]): string[] {
	const result = new Set<string>();
	for (const dir of directories) {
		const normalized = dir.replace(/\/+$/, '');
		if (!normalized) continue;
		result.add(normalized);
		try {
			result.add(realpathSync(normalized).replace(/\/+$/, ''));
		} catch {
			// Directory may already be removed.
		}
	}
	return [...result];
}

/** Whether a Linux process belongs to one managed run directory via env or cwd. */
export function matchesProcRunDirectory(
	pid: number,
	runDirs: readonly string[],
	hygieneDirs: readonly string[]
): boolean {
	if (process.platform !== 'linux') return false;
	for (const value of readTrackedEnvValues(pid)) {
		if (hygieneDirs.includes(value)) return true;
		if (runDirs.some((dir) => value === `${dir}/client.json` || value === `${dir}/hygiene`))
			return true;
	}
	const cwd = readProcCwd(pid);
	return Boolean(cwd && runDirs.some((dir) => cwd === dir || cwd.startsWith(`${dir}/`)));
}

function collectExcludedPids(rows: readonly CommandProcessRow[], worker: number): Set<number> {
	const excluded = new Set<number>([process.pid, worker]);
	const byPid = new Map(rows.map((row) => [row.pid, row]));
	for (let grew = true; grew; ) {
		grew = false;
		for (const row of rows) {
			if (excluded.has(row.pid) || !excluded.has(row.parent)) continue;
			if (row.parent !== worker) {
				excluded.add(row.pid);
				grew = true;
			}
		}
	}
	for (const row of rows) {
		if (!hygieneFinishPattern.test(row.args)) continue;
		for (
			let current: CommandProcessRow | undefined = row;
			current;
			current = byPid.get(current.parent)
		) {
			excluded.add(current.pid);
			if (current.pid === worker) break;
		}
	}
	return excluded;
}

async function addTrackedVictims(
	victims: Map<number, TrackedProcess>,
	tracked: Descendants | undefined,
	excluded: ReadonlySet<number>
): Promise<void> {
	if (!tracked) return;
	for (const row of (await tracked.alive()) ?? []) {
		if (row.proven && canSignalProcess(row.pid) && !excluded.has(row.pid))
			victims.set(row.pid, { pid: row.pid, started: row.started });
	}
}

function addProcVictims(
	victims: Map<number, TrackedProcess>,
	rows: readonly CommandProcessRow[] | null,
	dirs: { runDir: string; hygieneDir: string },
	excluded: ReadonlySet<number>
): void {
	if (!rows || process.platform !== 'linux') return;
	const runDirs = canonicalDirectories([dirs.runDir]);
	const hygieneDirs = canonicalDirectories([dirs.hygieneDir]);
	for (const row of rows) {
		if (!canSignalProcess(row.pid) || excluded.has(row.pid)) continue;
		if (matchesProcRunDirectory(row.pid, runDirs, hygieneDirs))
			victims.set(row.pid, { pid: row.pid, started: row.started });
	}
}

/** Terminate surviving child and run-tagged processes when a managed worker exits or stops. */
export async function terminateWorkerRunProcesses(
	{
		runDir,
		hygieneDir,
		worker,
		tracked
	}: { runDir: string; hygieneDir: string; worker: number; tracked?: Descendants },
	rows: readonly CommandProcessRow[] | null
): Promise<void> {
	const excluded = rows
		? collectExcludedPids(rows, worker)
		: new Set<number>([process.pid, worker]);
	const victims = new Map<number, TrackedProcess>();
	await addTrackedVictims(victims, tracked, excluded);
	addProcVictims(victims, rows, { runDir, hygieneDir }, excluded);
	const list = [...victims.values()];
	if (!list.length) return;
	await signalProcesses(list, 'SIGTERM');
	await delay(250);
	const stubborn = list.filter((item) => canSignalProcess(item.pid));
	if (stubborn.length) await signalProcesses(stubborn, 'SIGKILL');
}
