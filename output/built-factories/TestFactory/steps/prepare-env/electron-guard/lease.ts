/** One test Electron per computer: an exclusive directory holding who has it. */
import { mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { alive, stateDir } from './hostAsync';
import type { Lease } from './policy';

const lockDir = () => join(stateDir(), 'lock');

export function readLease(): Lease | null {
	try {
		return JSON.parse(readFileSync(join(lockDir(), 'lease.json'), 'utf8')) as Lease;
	} catch {
		return null;
	}
}

export function writeLease(lease: Lease): void {
	const next = join(lockDir(), 'lease.next');
	writeFileSync(next, JSON.stringify(lease), { mode: 0o600 });
	renameSync(next, join(lockDir(), 'lease.json'));
}

function abandoned(): boolean {
	const lease = readLease();
	if (lease) return !alive(lease.relayPid) && !(lease.supervisorPid && alive(lease.supervisorPid));
	try {
		return Date.now() - statSync(lockDir()).mtimeMs > 10_000;
	} catch {
		return false;
	}
}

export function takeLease(lease: Lease): boolean {
	mkdirSync(stateDir(), { recursive: true, mode: 0o700 });
	if (abandoned()) rmSync(lockDir(), { recursive: true, force: true });
	try {
		mkdirSync(lockDir(), { mode: 0o700 });
	} catch {
		return false;
	}
	writeLease(lease);
	return true;
}

export function releaseLease(relayPid: number): void {
	if (readLease()?.relayPid === relayPid) rmSync(lockDir(), { recursive: true, force: true });
}
