import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { socketPath } from './checkUnitBroker';
import { CheckoutBusy, lastingCheckout, unitStateHome } from './checkUnitCheckout';
import { ensurePool } from './checkUnitPoolRun';
import { readSocketStatus } from './checkUnitPoolState';
import { bridge } from './TestFactory/checkUnitBridgeSession';

/** Serve the requested commit. Main's own pool stays as it is for base scores. */
export async function openBridge(root: string, head: string, requested = head) {
	if (requested === head) return bridge(root, head);
	const directory = join(unitStateHome(), 'land');
	const deadline = Date.now() + 90_000;
	while (Date.now() < deadline) {
		// Screenshots and native tests connect separately and share one checkout.
		const pool = await readSocketStatus(socketPath(directory));
		if (pool?.pin === requested && pool.ready > 0) return bridge(directory, requested);
		const checkout = await lastingCheckout(root, 'land', requested, { waitMs: 0 }).catch(
			(error: unknown) => {
				if (error instanceof CheckoutBusy) return undefined;
				throw error;
			}
		);
		if (!checkout) {
			await delay(250);
			continue;
		}
		try {
			await ensurePool(directory, requested, { trial: false, dev: true });
			return await bridge(directory, requested);
		} finally {
			checkout.release();
		}
	}
	throw new CheckoutBusy('land');
}
