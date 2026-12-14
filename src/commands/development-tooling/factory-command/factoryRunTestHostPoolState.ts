import { randomBytes } from 'node:crypto';
import {
	mkdirSync,
	readFileSync,
	renameSync,
	rmSync,
	statSync,
	writeFileSync
} from 'node:fs';
import { join } from 'node:path';
import type { TestHostPoolState, TestHostSlot } from './factoryRunTestHostPool.types';

const LOCK_TIMEOUT_MS = 30_000;
const LOCK_POLL_MS = 25;
const LOCK_STALE_MS = 15_000;

export const defaultPoolSleep = (ms: number) =>
	new Promise<void>((resolve) => setTimeout(resolve, ms));

export function defaultIsPidAlive(pid: number): boolean {
	if (!Number.isInteger(pid) || pid <= 0) return false;
	try {
		process.kill(pid, 0);
		return true;
	} catch (err) {
		return (err as NodeJS.ErrnoException).code === 'EPERM';
	}
}

export async function withPoolLock<T>(
	stateDir: string,
	now: () => number,
	sleep: (ms: number) => Promise<void>,
	fn: () => T
): Promise<T> {
	mkdirSync(stateDir, { recursive: true });
	const lockDir = join(stateDir, 'pool.lock');
	const deadline = now() + LOCK_TIMEOUT_MS;
	for (;;) {
		try {
			mkdirSync(lockDir);
			writeFileSync(join(lockDir, 'pid'), String(process.pid), 'utf8');
			break;
		} catch (err) {
			if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
			const st = statSync(lockDir, { throwIfNoEntry: false });
			if (st && now() - st.mtimeMs > LOCK_STALE_MS) {
				rmSync(lockDir, { recursive: true, force: true });
				continue;
			}
			if (now() >= deadline) {
				throw Object.assign(new Error('Timed out waiting for test host pool lock'), {
					code: 'E_TEST_HOST_POOL_LOCK'
				});
			}
			await sleep(LOCK_POLL_MS);
		}
	}
	try {
		return fn();
	} finally {
		rmSync(lockDir, { recursive: true, force: true });
	}
}

export function readPoolState(stateDir: string): TestHostPoolState {
	const file = join(stateDir, 'slots.json');
	try {
		const parsed = JSON.parse(readFileSync(file, 'utf8')) as Partial<TestHostPoolState>;
		if (parsed && parsed.version === 1 && Array.isArray(parsed.slots)) {
			return { version: 1, slots: parsed.slots };
		}
	} catch {
		/* fresh pool state */
	}
	return { version: 1, slots: [] };
}

export function writePoolState(stateDir: string, state: TestHostPoolState): void {
	const file = join(stateDir, 'slots.json');
	const tmp = join(stateDir, `slots.${process.pid}.${randomBytes(4).toString('hex')}.tmp`);
	writeFileSync(tmp, JSON.stringify(state, null, 2) + '\n', { mode: 0o600 });
	renameSync(tmp, file);
}

export function prunePoolSlots(
	slots: TestHostSlot[],
	nowMs: number,
	staleMs: number,
	pidAlive: (pid: number) => boolean
): TestHostSlot[] {
	return slots.filter((s) => nowMs - s.heartbeatAt < staleMs && pidAlive(s.pid));
}
