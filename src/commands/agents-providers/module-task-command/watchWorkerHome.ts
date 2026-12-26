import { existsSync } from 'node:fs';
import { clearInterval, setInterval } from 'node:timers';

interface WorkerHome {
	parent?: number;
	folder?: string;
	everyMs?: number;
}

function alive(pid: number): boolean {
	try {
		process.kill(pid, 0);
		return true;
	} catch (error) {
		return error instanceof Error && 'code' in error && error.code === 'EPERM';
	}
}

/**
 * Calls `stop` once when the process that started this worker is gone or its folder is deleted.
 * A worker started by the system itself (parent 1) has no parent to lose. Returns the release.
 */
export function watchWorkerHome(
	stop: () => void,
	{ parent = process.ppid, folder = process.cwd(), everyMs = 2000 }: WorkerHome = {}
): () => void {
	const timer = setInterval(() => {
		if (existsSync(folder) && (parent <= 1 || alive(parent))) return;
		clearInterval(timer);
		stop();
	}, everyMs);
	timer.unref();
	return () => clearInterval(timer);
}
