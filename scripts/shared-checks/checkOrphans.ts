// @harness-uid u_sbz3zzk4fx
import type { CheckProcess } from './sharedCheck.types';
import { spawnSync } from 'node:child_process';

/**
 * Callers that end with their session: a shell (the land-check wrapper) or a one-shot
 * tracker land / host-work. Anything else under pid 1 (launchd, tmux, the tracker
 * service) is a long-lived host and keeps its clients.
 */
const shells = new Set(['sh', 'bash', 'zsh', 'dash', 'ksh', 'fish']);
const oneShot = /^(?:\S*\/)?(?:harness|tracker)\s+(?:tracker\s+)?(?:land|host-work)\b/;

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
 * A one-shot SSH shell disappears with its caller. The detached run.sh supervisor
 * instead owns cancellation and enforces a heartbeat deadline after disconnect.
 */
export function orphanedCheckClients(table: CheckProcess[], uid: number): number[] {
	const byPid = new Map(table.map((row) => [row.pid, row]));
	return table
		.filter((row) => row.uid === uid && isSubmissionClient(row.args))
		.filter((row) => callerGone(row, byPid))
		.map(({ pid }) => pid);
}

function isSubmissionClient(args: string): boolean {
	return (
		/\bscripts\/shared-checks\.ts\b/.test(args) && !/\s--(?:serve|drain|cancel|part)\b/.test(args)
	);
}

function callerGone(client: CheckProcess, byPid: Map<number, CheckProcess>): boolean {
	let row: CheckProcess | undefined = client;
	for (let depth = 0; row && depth < 32; depth++) {
		if (row.ppid <= 1) return endsWithSession(row.args);
		if (programName(row.args) !== 'bun') return false;
		row = byPid.get(row.ppid);
	}
	return false;
}

// Match both arguments of nohup bash "$dir/run.sh" "$dir", including their identical key.
const detachedRunner =
	/^\S+ (\/\S*\/\.cache\/harness\/land-checks\/[a-z0-9-]+-[a-f0-9]{40}-(?:main|[a-f0-9]{40}))\/run\.sh \1$/i;

function endsWithSession(args: string): boolean {
	const name = programName(args);
	if (name === 'bash' && detachedRunner.test(args.trim())) return false;
	return name === 'bun' || shells.has(name) || oneShot.test(args.trim());
}

function programName(args: string): string {
	const first = args.trim().split(/\s+/)[0] ?? '';
	return (first.split('/').pop() ?? '').replace(/^-/, '');
}
