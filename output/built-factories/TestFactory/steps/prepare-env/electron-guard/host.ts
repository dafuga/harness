/** The computer's own facts and actions. No rules here. */
import { execFileSync } from 'node:child_process';
import { platform } from 'node:os';
import {
	hostEnv,
	linuxFootprints,
	parseLinuxFreePercent,
	parseProcesses,
	parseTop,
	psArgs,
	topArgs
} from './hostAsync';
import type { Owner } from './policy';

export {
	alive,
	footprintsLater,
	freePercentLater,
	lowMemoryWindow,
	processesLater,
	signal,
	stateDir,
	totalMiB
} from './hostAsync';

const run = (command: string, args: string[]) =>
	execFileSync(command, args, {
		encoding: 'utf8',
		timeout: 20_000,
		maxBuffer: 32 * 1024 * 1024,
		stdio: ['ignore', 'pipe', 'ignore'],
		env: hostEnv
	});

export const processes = () => parseProcesses(run('/bin/ps', psArgs));

/** Memory footprint by process. macOS `top` MEM counts graphics memory; `ps` RSS does not. */
export const footprints = () =>
	platform() === 'darwin' ? parseTop(run('/usr/bin/top', topArgs)) : linuxFootprints(processes());

export function freePercent(): number {
	if (platform() === 'darwin') {
		const out = run('/usr/bin/memory_pressure', ['-Q']);
		return Number(/free percentage:\s*(\d+)%/.exec(out)?.[1] ?? 0);
	}
	return parseLinuxFreePercent();
}

/** The agent session or terminal that asked for this launch, or none. */
export function ownerSession(from = process.ppid): Owner | null {
	const table = new Map(processes().map((p) => [p.pid, p]));
	for (let p = table.get(from); p && p.pid > 1; p = table.get(p.ppid)) {
		const name = /(?:^|\/)(claude|codex)(?:\s|$)/.exec(p.command)?.[1];
		if (name) return { pid: p.pid, name };
	}
	return process.stdin.isTTY && !process.env.TMUX ? { pid: from, name: 'terminal' } : null;
}
