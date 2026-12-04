// @harness-uid u_ssl54cgk5j
import type { CosExitReceipt } from '../CosExitReceiptService.types';

/** Concise, credential-free summary for mirroring a CoS exit receipt into Tracker. */
export function formatCosExitReceiptSummary(receipt: CosExitReceipt): string {
	const { sessionName, host, identity, failureMode, classification, restart } = receipt;
	const fields: [string, string | number | null | undefined][] = [
		['mode', failureMode],
		['class', classification],
		['lastSeen', new Date(receipt.lastSeenAt).toISOString()],
		['firstMissing', new Date(receipt.firstMissingAt).toISOString()],
		['pane', identity.paneId],
		['panePid', identity.panePid],
		['claudePid', identity.claudePid],
		['exitStatus', receipt.exitStatus],
		['exitSignal', receipt.exitSignal],
		['restart', restart.status],
		['newPanePid', restart.newIdentity?.panePid],
		['newClaudePid', restart.newIdentity?.claudePid],
		['restartError', restart.error]
	];
	const pairs = fields
		.filter(([, value]) => value !== null && value !== undefined)
		.map(([key, value]) => `${key}=${value}`);
	return `CoS session ${sessionName} on ${host} ${pairs.join(' ')}`;
}
