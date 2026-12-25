import { join } from 'node:path';
import { PrivateBrowserHoldRepository } from '../../src/repositories/execution-runtimes/PrivateBrowserHoldRepository';
import type { PrivateBrowserHold } from '../../src/services/execution-runtimes/PrivateBrowserGateService.types';

/** An executor whose last page was checked, kept in memory. */
export function releasedHold(): PrivateBrowserHold {
	let held = false;
	return {
		get held() {
			return held;
		},
		keep: () => (held = true),
		release: () => void (held = false)
	};
}

/** The same for an executor that keeps its state in a folder. A new folder starts held. */
export function releaseHoldIn(state: string): string {
	const path = join(state, 'private-browser-hold');
	new PrivateBrowserHoldRepository(path).release();
	return path;
}
