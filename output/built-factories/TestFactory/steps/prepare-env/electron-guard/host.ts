/** The computer's own facts and actions. No rules here. */
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import { readFileSync } from 'node:fs';
import { platform, totalmem, userInfo } from 'node:os';
import { join } from 'node:path';
import type { Owner, Proc } from './policy';

const env = { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', LC_ALL: 'C' };
const read = promisify(execFile);
/** The same command, without blocking a long-running service. */
const later = async (command: string, args: string[]) =>
	(await read(command, args, { encoding: 'utf8', timeout: 20_000, maxBuffer: 32 * 1024 * 1024, env })).stdout;
const run = (command: string, args: string[]) =>
	execFileSync(command, args, {
		encoding: 'utf8',
		timeout: 20_000,
		maxBuffer: 32 * 1024 * 1024,
		stdio: ['ignore', 'pipe', 'ignore'],
		env
	});

export const totalMiB = () => totalmem() / 1024 ** 2;

export const stateDir = () =>
	process.env.HARNESS_ELECTRON_STATE_DIR ??
	join(userInfo().homedir, '.local/state/harness/electron');

export function alive(pid: number): boolean {
	try {
		process.kill(pid, 0);
		return true;
	} catch (error) {
		return (error as NodeJS.ErrnoException).code === 'EPERM';
	}
}

export function signal(pid: number, name: NodeJS.Signals): void {
	try {
		process.kill(pid, name);
	} catch {
		/* Already gone. */
	}
}

function ageMs(etime: string): number {
	const [days, clock] = etime.includes('-') ? etime.split('-') : ['0', etime];
	const seconds = clock.split(':').reduce((sum, part) => sum * 60 + Number(part), 0);
	return (Number(days) * 86400 + seconds) * 1000;
}

const psArgs = ['-axww', '-o', 'pid=,ppid=,etime=,command='];

function parseProcesses(text: string): Proc[] {
	return text.split('\n').flatMap((line) => {
		const m = /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(.*)$/.exec(line);
		return m ? [{ pid: +m[1], ppid: +m[2], ageMs: ageMs(m[3]), command: m[4] }] : [];
	});
}

export const processes = () => parseProcesses(run('/bin/ps', psArgs));
export const processesLater = async () => parseProcesses(await later('/bin/ps', psArgs));

const units: Record<string, number> = { B: 1 / 1024 ** 2, K: 1 / 1024, M: 1, G: 1024, T: 1024 ** 2 };

const topArgs = ['-l', '1', '-stats', 'pid,mem'];

function parseTop(text: string): Map<number, number> {
	const rows = text.matchAll(/^\s*(\d+)\*?\s+([\d.]+)([BKMGT])[+-]?\s*$/gm);
	return new Map([...rows].map((m) => [+m[1], Number(m[2]) * units[m[3]]]));
}

function linuxFootprints(list: Proc[]): Map<number, number> {
	const result = new Map<number, number>();
	for (const { pid } of list)
		try {
			const status = readFileSync(`/proc/${pid}/status`, 'utf8');
			const kib = (key: string) => Number(new RegExp(`^${key}:\\s+(\\d+)`, 'm').exec(status)?.[1] ?? 0);
			result.set(pid, (kib('VmRSS') + kib('VmSwap')) / 1024);
		} catch {
			/* Exited while being read. */
		}
	return result;
}

/** Memory footprint by process. macOS `top` MEM counts graphics memory; `ps` RSS does not. */
export const footprints = () =>
	platform() === 'darwin' ? parseTop(run('/usr/bin/top', topArgs)) : linuxFootprints(processes());
export const footprintsLater = async () =>
	platform() === 'darwin'
		? parseTop(await later('/usr/bin/top', topArgs))
		: linuxFootprints(await processesLater());

export function freePercent(): number {
	if (platform() === 'darwin') {
		const out = run('/usr/bin/memory_pressure', ['-Q']);
		return Number(/free percentage:\s*(\d+)%/.exec(out)?.[1] ?? 0);
	}
	const info = readFileSync('/proc/meminfo', 'utf8');
	const read = (key: string) => Number(new RegExp(`^${key}:\\s+(\\d+)`, 'm').exec(info)?.[1]);
	return Math.floor((100 * read('MemAvailable')) / read('MemTotal'));
}

/** True while macOS has its "out of application memory" window up. */
export async function lowMemoryWindow(): Promise<boolean> {
	if (platform() !== 'darwin') return false;
	const predicate = 'process == "loginwindow" AND eventMessage CONTAINS "LowMemoryPanel"';
	const out = await later('/usr/bin/log', ['show', '--last', '1m', '--style', 'compact', '--predicate', predicate]);
	return /LowMemoryPanel doLowMemorySampleSequence/.test(out);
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
