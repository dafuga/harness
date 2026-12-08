// @harness-uid u_5g22klsioo
import type { ProcessProbes, ProcessFacts, ProbeLimits } from './processProbes.types';
import { BoundedCommandAdapter } from '../../adapters/execution-runtimes/BoundedCommandAdapter';
import { existsSync, realpathSync } from 'node:fs';

/** How long one tool may take before it is ended. It is this process's own child. */
const probeMs = 3000;
/** How many tools may run at a time, over all probes of this process. */
const atOnce = 8;
const waiting: (() => void)[] = [];
let running = 0;

/** A turn among the few tools that may run at a time; the answer gives the turn back. */
async function turn(): Promise<() => void> {
	if (running >= atOnce) await new Promise<void>((next) => waiting.push(next));
	else running += 1;
	return () => {
		const next = waiting.shift();
		if (next) next();
		else running -= 1;
	};
}

async function facts(ran: ProcessProbes['ran'], pid: number): Promise<ProcessFacts | null> {
	const { out } = await ran('ps', ['-p', String(pid), '-o', 'ppid=,pgid=,tty=,lstart=,comm=']);
	const row = /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(\w+\s+\w+\s+\d+\s+[\d:]+\s+\d+)\s+(.+?)\s*$/;
	const found = row.exec(out.split('\n')[0] ?? '');
	if (!found) return null;
	const [parent, group] = [Number(found[1]), Number(found[2])];
	return { parent, group, terminal: found[3], started: found[4], name: found[5] };
}

/** lsof lives in /usr/sbin on macOS, which a launcher's PATH may lack; without it no program can be read. */
const lsof = existsSync('/usr/sbin/lsof') ? '/usr/sbin/lsof' : 'lsof';

/** By the file the system holds open as the program of the process, not by a name it gives. */
async function executable(ran: ProcessProbes['ran'], pid: number): Promise<string | null> {
	const { out } = await ran(lsof, ['-a', '-p', String(pid), '-d', 'txt', '-Fn']);
	const first = out.split('\n').find((line) => line.startsWith('n/'));
	try {
		return first ? realpathSync(first.slice(1)) : null;
	} catch {
		return null;
	}
}

/**
 * The looks the runner takes at processes. Every tool is bounded in time and ended when it is
 * late or when the work it belongs to is over, and only a few run at once.
 */
export function processProbes(limits: ProbeLimits = {}): ProcessProbes {
	const options = {
		maxBuffer: 16_000_000,
		timeoutMs: limits.timeoutMs ?? probeMs,
		env: { LC_ALL: 'C' },
		signal: limits.signal
	};
	const ran = async (file: string, args: string[]) => {
		const done = await turn();
		if (limits.signal?.aborted) return (done(), { ok: false, out: '' });
		try {
			const result = await new BoundedCommandAdapter().run(file, args, options);
			return { ok: result.code === 0, out: result.stdout.toString('utf8') };
		} catch {
			return { ok: false, out: '' };
		} finally {
			done();
		}
	};
	return { ran, facts: (pid) => facts(ran, pid), executable: (pid) => executable(ran, pid) };
}

export type { ProcessFacts, ProcessProbes, ProbeLimits } from './processProbes.types';
