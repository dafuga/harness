import { mkdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { uiPartTransportFail } from './factoryRunUiPartTransport';

const PUSH_LOCK_TIMEOUT_MS = 5 * 60_000;
const PUSH_LOCK_POLL_MS = 100;
const PUSH_LOCK_HEARTBEAT_MS = 5_000;
const PUSH_LOCK_ORPHAN_GRACE_MS = 10_000;
export const PUSH_MAX_ATTEMPTS = 3;
export const PUSH_RETRY_DELAY_MS = 1_500;

export const sleepTransport = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function isPidAlive(pid: number): boolean {
	if (!Number.isInteger(pid) || pid <= 0) return false;
	try {
		process.kill(pid, 0);
		return true;
	} catch (err) {
		return (err as NodeJS.ErrnoException).code === 'EPERM';
	}
}

function isLockStale(lockDir: string): boolean {
	const pidFile = join(lockDir, 'owner.pid');
	try {
		const raw = readFileSync(pidFile, 'utf8').trim();
		const pid = Number(raw);
		return !isPidAlive(pid);
	} catch {
		try {
			const st = statSync(lockDir);
			return Date.now() - st.mtimeMs > PUSH_LOCK_ORPHAN_GRACE_MS;
		} catch {
			return false;
		}
	}
}

export async function withHostPushLock<T>(
	host: string,
	lockRoot: string,
	fn: () => Promise<T>
): Promise<T> {
	const safeHost = host.replace(/[^A-Za-z0-9._-]/g, '_');
	const lockDir = join(lockRoot, `harness-ui-push-lock-${safeHost}`);
	const pidFile = join(lockDir, 'owner.pid');
	const deadline = Date.now() + PUSH_LOCK_TIMEOUT_MS;
	let acquired = false;
	while (!acquired) {
		try {
			mkdirSync(lockDir);
			writeFileSync(pidFile, String(process.pid), 'utf8');
			acquired = true;
		} catch (err) {
			const code = (err as NodeJS.ErrnoException).code;
			if (code !== 'EEXIST') throw err;
			if (isLockStale(lockDir)) {
				try {
					rmSync(lockDir, { recursive: true, force: true });
				} catch {}
				continue;
			}
			if (Date.now() >= deadline) {
				uiPartTransportFail(`Timed out waiting for push lock on ${host}`);
			}
			await sleepTransport(PUSH_LOCK_POLL_MS);
		}
	}
	const heartbeat = setInterval(() => {
		try {
			const now = new Date();
			utimesSync(lockDir, now, now);
		} catch {}
	}, PUSH_LOCK_HEARTBEAT_MS);
	if (typeof heartbeat.unref === 'function') heartbeat.unref();
	try {
		return await fn();
	} finally {
		clearInterval(heartbeat);
		try {
			rmSync(lockDir, { recursive: true, force: true });
		} catch {}
	}
}
