/** Runs inside Electron's own launchd group, and ends Electron on every way out. */
import { spawn } from 'node:child_process';
import { openSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { alive, footprints, processes, signal } from './host';
import { readLease, writeLease } from './lease';
import { limits, total, tree } from './policy';
import type { Spec } from './supervise.types';

export async function supervise(dir: string): Promise<void> {
	const spec = JSON.parse(readFileSync(join(dir, 'spec.json'), 'utf8')) as Spec;
	unlinkSync(join(dir, 'spec.json'));
	const child = spawn(spec.binary, spec.args, {
		cwd: spec.cwd,
		env: spec.env,
		stdio: ['ignore', openSync(join(dir, 'out.log'), 'a'), openSync(join(dir, 'err.log'), 'a')]
	});
	const lease = readLease();
	if (lease) writeLease({ ...lease, supervisorPid: process.pid, electronPid: child.pid ?? null });
	let ending = false;
	const end = (message: string) => {
		if (ending) return;
		ending = true;
		if (message) writeFileSync(join(dir, 'error'), message);
		stopTree(child.pid!);
	};
	for (const name of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(name, () => end(''));
	const relay = setInterval(() => !alive(spec.relayPid) && end('the launching process ended'), 500);
	const memory = setInterval(() => {
		const used = total(tree(processes(), child.pid!), footprints());
		if (used > spec.limitMiB)
			end(`Electron stopped: it used ${Math.round(used)} MiB, over the ${Math.min(spec.limitMiB, limits.electronMiB)} MiB limit`);
	}, 2000);
	const code = await new Promise<number>((done) => {
		child.on('error', (error) => (writeFileSync(join(dir, 'error'), error.message), done(1)));
		child.on('exit', (status) => done(status ?? 1));
	});
	clearInterval(relay);
	clearInterval(memory);
	writeFileSync(join(dir, 'exit'), String(ending ? 1 : code));
	if (!alive(spec.relayPid)) rmSync(dir, { recursive: true, force: true });
}

/** Children are listed before the parent dies, so none slips away by being re-parented. */
export function stopTree(root: number): void {
	const pids = tree(processes(), root);
	for (const pid of pids) signal(pid, 'SIGTERM');
	setTimeout(() => {
		for (const pid of new Set([...pids, ...tree(processes(), root)])) if (alive(pid)) signal(pid, 'SIGKILL');
	}, 2000);
}
