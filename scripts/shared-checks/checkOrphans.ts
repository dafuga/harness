// @harness-uid u_sbz3zzk4fx
import type { CheckProcess } from './sharedCheck.types';
import { spawnSync } from 'node:child_process';

/** Long-lived hosts that legitimately run under pid 1 and keep their sessions alive. */
const hosts = new Set(['launchd', 'tmux', 'screen', 'systemd', 'sshd', 'init']);

export function listCheckProcesses(): CheckProcess[] {
	const listed = spawnSync('ps', ['-axo', 'pid=,ppid=,uid=,args='], {
		encoding: 'utf8',
		timeout: 10_000
	});
	return listed.status === 0 ? parseCheckProcesses(listed.stdout) : [];
}

export function parseCheckProcesses(table: string): CheckProcess[] {
	return table.split('\n').flatMap((line) => {
		const match = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(.*)$/.exec(line);
		if (!match) return [];
		return [{ pid: +match[1]!, ppid: +match[2]!, uid: +match[3]!, args: match[4]! }];
	});
}

/**
 * Submission clients whose caller is gone. A land-check wrapper whose ssh died is
 * reparented to pid 1 and never runs its cleanup, so its client would wait (and
 * compete for the worker latch) forever.
 */
export function orphanedCheckClients(table: CheckProcess[], uid: number): number[] {
	const byPid = new Map(table.map((row) => [row.pid, row]));
	return table
		.filter((row) => row.uid === uid && isSubmissionClient(row.args))
		.filter((row) => callerGone(row, byPid))
		.map(({ pid }) => pid);
}

function isSubmissionClient(args: string): boolean {
	return /\bscripts\/shared-checks\.ts\b/.test(args) && !/\s--(?:serve|cancel|part)\b/.test(args);
}

function callerGone(client: CheckProcess, byPid: Map<number, CheckProcess>): boolean {
	let row: CheckProcess | undefined = client;
	for (let depth = 0; row && depth < 32; depth++) {
		if (row.ppid <= 1) return !hosts.has(programName(row.args));
		if (programName(row.args) !== 'bun') return false;
		row = byPid.get(row.ppid);
	}
	return false;
}

function programName(args: string): string {
	const first = args.trim().split(/\s+/)[0] ?? '';
	return (first.split('/').pop() ?? '').replace(/^-/, '');
}
