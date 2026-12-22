// @harness-uid u_wtlwl3ldsd
import type { ChildProcess } from 'node:child_process';

/**
 * Signals the whole process group of a command. Only for a command spawned `detached`, whose
 * group holds nothing but what it started.
 */
export function signalGroup(child: ChildProcess, signal: 'SIGTERM' | 'SIGKILL'): void {
	try {
		if (child.pid) process.kill(-child.pid, signal);
	} catch {
		// The group is already gone.
	}
}

export { groupTeardown } from './run-isolated/groupTeardown';

export type { GroupTiming } from './groupTeardown.types';
