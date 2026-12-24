import { join } from 'node:path';
import { PrivateBrowserHoldRepository } from '../../../repositories/execution-runtimes/PrivateBrowserHoldRepository';
import { PrivateBrowserGateService } from '../../../services/execution-runtimes/PrivateBrowserGateService';
import type { PrivateBrowserCleanup } from '../../../services/execution-runtimes/PrivateBrowserGateService.types';

/** The gate of one executor. Its hold is kept in the state folder, so a restart cannot lift it. */
export function createPrivateGate(
	cleanup: PrivateBrowserCleanup,
	state: string,
	revokeViewer: () => Promise<void> | undefined
): PrivateBrowserGateService {
	const revokeInput = async () => {
		await revokeViewer();
		await cleanup.revokeInput();
	};
	const hold = new PrivateBrowserHoldRepository(join(state, 'private-browser-hold'));
	return new PrivateBrowserGateService({ ...cleanup, revokeInput }, hold);
}
