/** Stands in for the Electron binary: takes the lock, starts it elsewhere, relays its output. */
import { existsSync, mkdtempSync, openSync, readFileSync, readSync, closeSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { alive, footprints, freePercent, ownerSession, processes, signal } from './host';
import { launchGroup } from './launch-group';
import { readLease, releaseLease, takeLease } from './lease';
import { launchRefusal, limits, renderProcess, tree, type Lease } from './policy';

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
const env = (name: string) => Number(process.env[name] ?? NaN);

export async function relay(binary: string, args: string[]): Promise<number> {
	const dir = mkdtempSync(join(tmpdir(), 'harness-electron-'));
	let cleanUp = () => {};
	try {
		await acquire();
		refuseWhenLow();
		writeFileSync(
			join(dir, 'spec.json'),
			JSON.stringify({ binary, args, cwd: process.cwd(), env: process.env, relayPid: process.pid, limitMiB: Math.min(limits.electronMiB, env('HARNESS_ELECTRON_LIMIT_MIB') || limits.electronMiB) }),
			{ mode: 0o600 }
		);
		for (const name of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const)
			process.on(name, () => {
				const pid = readLease()?.supervisorPid;
				if (pid) signal(pid, 'SIGTERM');
				else process.exit(130);
			});
		cleanUp = launchGroup([process.execPath, resolve(import.meta.dirname, 'guard-electron.ts'), '--supervise', dir], dir);
		const code = await follow(dir);
		await confirmGone();
		return code;
	} finally {
		cleanUp();
		releaseLease(process.pid);
		rmSync(dir, { recursive: true, force: true });
	}
}

async function acquire(): Promise<void> {
	const lease: Lease = {
		kind: process.env.HARNESS_ELECTRON_KIND === 'preview' ? 'preview' : 'test',
		item: process.env.HARNESS_TRACKER_ITEM ?? /-([a-z0-9]{6})(?:\/|$)/.exec(process.cwd())?.[1] ?? basename(process.cwd()),
		owner: ownerSession(),
		relayPid: process.pid,
		supervisorPid: null,
		electronPid: null,
		startedAt: Date.now()
	};
	const until = Date.now() + (Number.isNaN(env('HARNESS_ELECTRON_WAIT_MS')) ? 60_000 : env('HARNESS_ELECTRON_WAIT_MS'));
	while (!takeLease(lease)) {
		const held = readLease();
		if (Date.now() >= until)
			throw new Error(`another test Electron is open (${held?.item ?? 'starting'}, process ${held?.relayPid ?? '?'}). Only one runs per computer.`);
		await pause(250);
	}
}

function refuseWhenLow(): void {
	const floor = Math.max(limits.launchFreePercent, env('HARNESS_ELECTRON_FREE_FLOOR') || 0);
	const reason = launchRefusal(freePercent(), floor, renderProcess(footprints()));
	if (reason) throw new Error(reason);
}

async function follow(dir: string): Promise<number> {
	const streams = [{ file: 'out.log', to: process.stdout, at: 0 }, { file: 'err.log', to: process.stderr, at: 0 }];
	const drain = () => streams.forEach((stream) => copyNew(dir, stream));
	const started = Date.now();
	while (!existsSync(join(dir, 'exit'))) {
		drain();
		const supervisor = readLease()?.supervisorPid;
		if (supervisor ? !alive(supervisor) && !existsSync(join(dir, 'exit')) : Date.now() - started > 30_000)
			throw new Error(`the Electron supervisor ${supervisor ? 'died' : 'never started'}`);
		await pause(50);
	}
	drain();
	if (existsSync(join(dir, 'error'))) console.error(readFileSync(join(dir, 'error'), 'utf8'));
	return Number(readFileSync(join(dir, 'exit'), 'utf8') || 1);
}

function copyNew(dir: string, stream: { file: string; to: NodeJS.WriteStream; at: number }): void {
	if (!existsSync(join(dir, stream.file))) return;
	const file = openSync(join(dir, stream.file), 'r');
	const buffer = Buffer.alloc(65536);
	for (let n = readSync(file, buffer, 0, buffer.length, stream.at); n > 0; n = readSync(file, buffer, 0, buffer.length, stream.at)) {
		stream.to.write(Buffer.from(buffer.subarray(0, n)));
		stream.at += n;
	}
	closeSync(file);
}

async function confirmGone(): Promise<void> {
	const pid = readLease()?.electronPid;
	if (!pid) return;
	for (let left = 40; left > 0; left--) {
		if (!alive(pid)) return;
		await pause(100);
	}
	for (const id of tree(processes(), pid)) signal(id, 'SIGKILL');
	await pause(200);
	if (alive(pid)) throw new Error(`Electron process ${pid} is still running`);
}
