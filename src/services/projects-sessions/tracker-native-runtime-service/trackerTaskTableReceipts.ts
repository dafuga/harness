import type { TrackerWireValue } from '../TrackerHubSyncService.types';
import type { TrackerSpokeLoopOptions } from '../TrackerSpokeLoopService.types';
import { createTrackerSpokeRequester } from '../TrackerSpokeSyncService';
import { trackerTaskTableReceipt } from './trackerTaskTable';

const receiptPath = '/sync/model-status/receipt';
const timeoutMs = 10_000;
/** Say again now and then, so a hub that lost its record gets it back. */
const repeatMs = 60 * 60_000;
const retryMs = 5 * 60_000;

/**
 * Tells the hub what this computer did with the table of the last pull. Only a link with the
 * computer's own key reports. A hub without the route, or any failure, never reaches the pull.
 */
export function trackerTaskTableReceipts(options: TrackerSpokeLoopOptions) {
	const { store, now = Date.now } = options;
	let settled = { body: '', until: 0 };
	let sending = false;
	return async (policy: TrackerWireValue, signal: AbortSignal): Promise<void> => {
		if (!options.nodeScoped || sending) return;
		const receipt = trackerTaskTableReceipt(store, policy);
		if (!receipt) return;
		const body = JSON.stringify({ ...receipt, node: store.node });
		if (body === settled.body && now() < settled.until) return;
		sending = true;
		// Every try is signed anew, because the hub refuses a signature after five minutes.
		const send = createTrackerSpokeRequester({
			...options,
			transport: (request) => options.transport(request, signal)
		});
		try {
			await send({ method: 'POST', pathAndQuery: receiptPath, body }, timeoutMs);
			settled = { body, until: now() + repeatMs };
		} catch {
			settled = { body, until: now() + retryMs };
		} finally {
			sending = false;
		}
	};
}
