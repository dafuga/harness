/** The 30 second safety net, run by the Harness host service. */
import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { userInfo } from 'node:os';
import { groupReader } from './group';
import {
	alive,
	footprintsLater,
	freePercentLater,
	lowMemoryWindow,
	processesLater,
	signal
} from './hostAsync';
import { readLease } from './lease';
import { limits, tree, type Proc } from './policy';
import { largestGroups, lowMemoryDue, sweepElectron, type Stop } from './sweep';

const item = 'jm0247';

export interface Watch {
	report?: boolean;
	everyMs?: number;
	alert?: (message: string) => void;
}

function trackerAlert(message: string): void {
	const cli = join(userInfo().homedir, '.local/bin/tracker');
	execFile(cli, ['alert', item, message], (error) => error && console.error(error.message));
}

export function electronWatch(options: Watch = {}) {
	const report = options.report ?? process.env.HARNESS_ELECTRON_GUARD === 'report';
	const alert = options.alert ?? (report ? () => {} : trackerAlert);
	const memory = { unmanagedSince: new Map<number, number>() };
	const low = { since: null as number | null, alertedAt: null as number | null };
	const window = { at: 0, up: false };
	let last = 0;
	return async (now = Date.now()): Promise<string[]> => {
		if (now - last < (options.everyMs ?? 30_000)) return [];
		last = now;
		const [processes, footprints] = await Promise.all([processesLater(), footprintsLater()]);
		const stops = sweepElectron({ processes, footprints, lease: readLease(), alive, memory, now });
		const lines = stops.map((stop) => stopOne(stop, report, processes));
		for (const line of lines) alert(line);
		if (now - window.at >= limits.lowMemoryMs / 2)
			Object.assign(window, { at: now, up: await lowMemoryWindow().catch(() => false) });
		const free = await freePercentLater();
		if (lowMemoryDue(low, window.up || free < limits.brakeFreePercent, now)) {
			const message = await lowMemoryMessage(free, window.up, processes, footprints);
			lines.push(message);
			alert(message);
		}
		return lines;
	};
}

function stopOne(stop: Stop, report: boolean, processes: Proc[]): string {
	const text = `Test Electron ${stop.pid} (started by item ${stop.item}): ${stop.reason}.`;
	if (report) return `[report only] would stop. ${text}`;
	for (const pid of stop.pids) signal(pid, 'SIGTERM');
	setTimeout(() => {
		for (const pid of tree(processes, stop.pid)) if (alive(pid)) signal(pid, 'SIGKILL');
	}, 3000).unref();
	return `Stopped. ${text}`;
}

async function lowMemoryMessage(
	free: number,
	window: boolean,
	processes: Proc[],
	footprints: Map<number, number>
): Promise<string> {
	const groups = largestGroups(processes, footprints, await groupReader()).slice(0, 4);
	const list = groups
		.map((g) => `${g.name}: ${(g.mib / 1024).toFixed(1)} GiB in ${g.count} processes`)
		.join('; ');
	const state = window ? 'macOS shows its low memory window' : `only ${free}% memory is free`;
	return `Low memory for 2 minutes: ${state}. Largest groups: ${list}.`;
}
