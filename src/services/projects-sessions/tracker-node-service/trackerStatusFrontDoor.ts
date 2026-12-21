// @harness-uid u_gvqtr5mdwv
import { clearInterval, setInterval } from 'node:timers';
import { bindTrackerListener } from './trackerNodeListeners';
import { trackerStatusWorkerScript } from './trackerStatusWorkerScript';
import type {
	TrackerStatusFrontDoor,
	TrackerStatusFrontDoorOptions,
	TrackerWorkerReply
} from './trackerStatusFrontDoor.types';

const defaultProbeMs = 400;
const defaultSnapshotIntervalMs = 2_000;

/**
 * Owns the public loopback API port on a dedicated Worker thread so /health always answers
 * immediately and /status answers within statusProbeMs from the last published snapshot even
 * when the main thread blocks in SQLite pread() or posix_spawn().
 */
export async function bindTrackerStatusFrontDoor(
	options: TrackerStatusFrontDoorOptions
): Promise<TrackerStatusFrontDoor> {
	const backend = bindTrackerListener(0, 'api', options.lifetime, options.handle);
	const url = URL.createObjectURL(
		new Blob([trackerStatusWorkerScript], { type: 'text/javascript' })
	);
	const worker = new Worker(url);
	try {
		const port = await startWorker(worker, {
			port: options.port,
			backendPort: backend.port,
			node: options.node,
			role: options.role,
			pid: process.pid,
			probeMs: options.statusProbeMs ?? defaultProbeMs
		});
		const publish = () => postSnapshot(worker, options.readStatus);
		const timer = setInterval(publish, options.snapshotIntervalMs ?? defaultSnapshotIntervalMs);
		timer.unref?.();
		return {
			port,
			refresh: publish,
			close: () => closeFrontDoor({ timer, worker, url, backend })
		};
	} catch (error) {
		worker.terminate();
		URL.revokeObjectURL(url);
		await backend.close();
		throw error;
	}
}

function startWorker(worker: Worker, config: Record<string, unknown>): Promise<number> {
	return new Promise((resolve, reject) => {
		const onMessage = (event: MessageEvent<TrackerWorkerReply>) => {
			const msg = event.data;
			if (msg.type === 'ready') {
				cleanup();
				resolve(msg.port);
			} else if (msg.type === 'error') {
				cleanup();
				reject(new Error(msg.message));
			}
		};
		const onError = (event: ErrorEvent) => {
			cleanup();
			reject(new Error(event.message || 'Tracker status worker failed to start'));
		};
		const cleanup = () => {
			worker.removeEventListener('message', onMessage);
			worker.removeEventListener('error', onError);
		};
		worker.addEventListener('message', onMessage);
		worker.addEventListener('error', onError);
		worker.postMessage({ type: 'start', ...config });
	});
}

function postSnapshot(worker: Worker, readStatus: TrackerStatusFrontDoorOptions['readStatus']) {
	try {
		const status = readStatus();
		if (status)
			worker.postMessage({ type: 'snapshot', body: JSON.stringify(status), at: Date.now() });
	} catch {
		// Keep serving the previous snapshot if one refresh fails transiently.
	}
}

async function closeFrontDoor({
	timer,
	worker,
	url,
	backend
}: {
	timer: ReturnType<typeof setInterval>;
	worker: Worker;
	url: string;
	backend: ReturnType<typeof bindTrackerListener>;
}) {
	clearInterval(timer);
	await new Promise<void>((resolve) => {
		const timeout = setTimeout(resolve, 1_000);
		timeout.unref?.();
		const onMessage = (event: MessageEvent<TrackerWorkerReply>) => {
			if (event.data.type !== 'closed') return;
			clearTimeout(timeout);
			worker.removeEventListener('message', onMessage);
			resolve();
		};
		worker.addEventListener('message', onMessage);
		worker.postMessage({ type: 'close' });
	});
	worker.terminate();
	URL.revokeObjectURL(url);
	await backend.close();
}
