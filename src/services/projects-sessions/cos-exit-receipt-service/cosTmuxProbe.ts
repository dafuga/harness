// @harness-uid u_dlqac77gb2
import { basename } from 'node:path';
import { runTrackerHostCommand } from '../../../adapters/projects-sessions/tracker-host-process-adapter/trackerHostCommand';
import type { CosSessionIdentity, CosSessionProbe } from '../CosExitReceiptService.types';
import { sanitizeCommandName } from './cosExitReceiptSanitize';

const noServer =
	/^(?:no server running on |no sessions|error connecting to .+ \(No such file or directory\))/i;

const probeFields = [
	'session_name',
	'session_created',
	'pid',
	'pane_id',
	'pane_pid',
	'pane_dead',
	'pane_dead_status',
	'pane_dead_signal',
	'pane_dead_time',
	'pane_current_command'
];
const probeFormat = probeFields.map((field) => `#{${field}}`).join('|');

export interface CosTmuxProbeOptions {
	tmux: string;
	socket?: string;
	sessionName?: string;
	processNames?: readonly string[];
	psExecutable?: string;
}

export function createCosTmuxProbe(options: CosTmuxProbeOptions) {
	const socket = options.socket ?? 'default';
	const sessionName = options.sessionName ?? 'cos';
	const processNames = new Set((options.processNames ?? ['claude']).map((n) => n.toLowerCase()));
	const psExecutable = options.psExecutable ?? '/bin/ps';
	return async (signal: AbortSignal): Promise<CosSessionProbe> => {
		const args = ['-L', socket, 'list-panes', '-a', '-F', probeFormat];
		const result = await runTrackerHostCommand(options.tmux, args, signal);
		if (result.code !== 0 && noServer.test(result.stderr)) return { status: 'missing' };
		if (result.code !== 0) return { status: 'missing' };
		const row = parseMatchingPane(result.stdout, sessionName, socket);
		if (!row) return { status: 'missing' };
		if (row.dead) {
			return {
				status: 'pane_dead',
				identity: row.identity,
				exitStatus: row.exitStatus,
				exitSignal: row.exitSignal,
				deadAt: row.deadAt
			};
		}
		const claudePid =
			row.identity.panePid !== null
				? await findTrackedProcessPid(psExecutable, row.identity.panePid, processNames, signal)
				: null;
		return { status: 'alive', identity: { ...row.identity, claudePid } };
	};
}

function parseMatchingPane(stdout: string, sessionName: string, socket: string) {
	for (const line of stdout.trimEnd().split('\n')) {
		if (!line) continue;
		const [name, created, server, paneId, panePid, dead, status, sig, deadTime, command] =
			line.split('|');
		if (name !== sessionName) continue;
		const identity: CosSessionIdentity = {
			socket,
			serverPid: parseOptionalInt(server),
			sessionCreatedAt: parseOptionalEpochMs(created),
			paneId: /^%[0-9]+$/.test(paneId ?? '') ? paneId : null,
			panePid: parseOptionalInt(panePid),
			claudePid: null,
			currentCommand: sanitizeCommandName(command)
		};
		return {
			identity,
			dead: dead === '1',
			exitStatus: parseOptionalInt(status),
			exitSignal: parseOptionalInt(sig),
			deadAt: parseOptionalEpochMs(deadTime)
		};
	}
	return null;
}

/** Inspect only PID, PPID, and executable basename (comm) — never command arguments or env. */
async function findTrackedProcessPid(
	psExecutable: string,
	panePid: number,
	processNames: ReadonlySet<string>,
	signal: AbortSignal
): Promise<number | null> {
	const result = await runTrackerHostCommand(psExecutable, ['-eo', 'pid=,ppid=,comm='], signal);
	if (result.code !== 0) return null;
	const { rootComm, byParent } = parseProcessTree(result.stdout, panePid);
	if (rootComm && processNames.has(rootComm)) return panePid;
	const queue = [...(byParent.get(panePid) ?? [])];
	while (queue.length > 0) {
		const current = queue.shift()!;
		if (processNames.has(current.comm)) return current.pid;
		queue.push(...(byParent.get(current.pid) ?? []));
	}
	return null;
}

function parseProcessTree(stdout: string, panePid: number) {
	const byParent = new Map<number, { pid: number; comm: string }[]>();
	let rootComm: string | null = null;
	for (const line of stdout.split('\n')) {
		const match = line.trim().match(/^(\d+)\s+(\d+)\s+(.+)$/);
		if (!match) continue;
		const pid = Number(match[1]);
		const ppid = Number(match[2]);
		const comm = basename(match[3].trim()).toLowerCase();
		if (pid === panePid) rootComm = comm;
		const list = byParent.get(ppid) ?? [];
		list.push({ pid, comm });
		byParent.set(ppid, list);
	}
	return { rootComm, byParent };
}

function parseOptionalInt(value: string | undefined): number | null {
	if (!value || !/^-?[0-9]{1,13}$/.test(value)) return null;
	return Number(value);
}

function parseOptionalEpochMs(value: string | undefined): number | null {
	const seconds = parseOptionalInt(value);
	return seconds !== null && seconds > 0 ? seconds * 1000 : null;
}
