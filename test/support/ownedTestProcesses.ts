import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

function isOwned(pid: number, identity: string): boolean {
	try {
		return execFileSync('/bin/ps', ['-p', String(pid), '-o', 'command='], {
			encoding: 'utf8',
			stdio: ['ignore', 'pipe', 'ignore'],
			timeout: 1000
		}).includes(identity);
	} catch (error) {
		if ((error as { status?: number }).status === 1) return false;
		throw error;
	}
}

/** Stop only recorded processes whose live command still names this fixture invocation. */
export async function stopOwnedTestProcesses(records: Array<{ pid: number; identity: string }>) {
	const signalled = records.filter(
		({ pid, identity }) => Number.isSafeInteger(pid) && pid > 0 && identity
	);
	for (const { pid, identity } of signalled) {
		if (!isOwned(pid, identity)) continue;
		try {
			process.kill(pid, 'SIGKILL');
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error;
		}
	}
	for (let attempt = 0; attempt < 10; attempt++) {
		if (!signalled.some(({ pid, identity }) => isOwned(pid, identity))) return;
		await sleep(50);
	}
	throw new Error('A fixture-owned process survived cleanup');
}

export function recordedTestProcess(path: string, identity: string) {
	try {
		return { pid: Number(readFileSync(path, 'utf8')), identity };
	} catch {
		return { pid: 0, identity };
	}
}
