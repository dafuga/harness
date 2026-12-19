// @harness-uid u_uaeavhckin
import { realpathSync } from 'node:fs';
import type { GateState } from './trackerCheckoutGate.types';

const gates = new Map<string, GateState>();

function gateKey(stateDirectory: string): string {
	try {
		return realpathSync(stateDirectory);
	} catch {
		return stateDirectory;
	}
}

/** Whether a git worktree checkout is currently running for this host state directory. */
export function isTrackerCheckoutActive(stateDirectory: string): boolean {
	return gates.get(gateKey(stateDirectory))?.active === true;
}

/** Serialize repository checkouts on one computer, releasing the gate on failure or cancellation. */
export async function withTrackerCheckoutGate<T>(
	stateDirectory: string,
	signal: AbortSignal,
	work: () => Promise<T>
): Promise<T> {
	signal.throwIfAborted();
	const key = gateKey(stateDirectory);
	await acquireGate(key, signal);
	try {
		signal.throwIfAborted();
		return await work();
	} finally {
		releaseGate(key);
	}
}

function acquireGate(key: string, signal: AbortSignal): Promise<void> {
	let gate = gates.get(key);
	if (!gate) {
		gate = { active: true, queue: [] };
		gates.set(key, gate);
		return Promise.resolve();
	}
	if (!gate.active) {
		gate.active = true;
		return Promise.resolve();
	}
	return new Promise<void>((resolve, reject) => {
		const entry = {
			grant: () => {
				signal.removeEventListener('abort', onAbort);
				resolve();
			}
		};
		const onAbort = () => {
			const index = gate.queue.indexOf(entry);
			if (index >= 0) gate.queue.splice(index, 1);
			reject(signal.reason);
		};
		gate.queue.push(entry);
		signal.addEventListener('abort', onAbort, { once: true });
	});
}

function releaseGate(key: string): void {
	const gate = gates.get(key);
	if (!gate) return;
	const next = gate.queue.shift();
	if (next) {
		next.grant();
		return;
	}
	gate.active = false;
	gates.delete(key);
}
