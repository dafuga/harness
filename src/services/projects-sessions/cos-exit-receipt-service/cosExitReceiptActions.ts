// @harness-uid u_e47mexmukh
import type {
	CosExitReceipt,
	CosExitReceiptOptions,
	CosReceiptTrackerState
} from '../CosExitReceiptService.types';
import { sanitizeCosReceiptText } from './cosExitReceiptSanitize';
import type { CosExitReceiptStore } from './cosExitReceiptStore';

export async function attemptCosRestart(
	store: CosExitReceiptStore,
	options: Pick<CosExitReceiptOptions, 'probe' | 'restart'>,
	context: {
		state: CosReceiptTrackerState;
		receipt: CosExitReceipt;
		now: () => number;
		signal: AbortSignal;
	}
): Promise<void> {
	const { state, receipt, now, signal } = context;
	const restartAt = now();
	try {
		const outcome = await options.restart!(receipt, signal);
		if (outcome.ok) {
			const after = await options.probe(signal);
			const newIdentity = after.status === 'alive' ? after.identity : null;
			receipt.restart = { status: 'restarted', at: restartAt, newIdentity, error: null };
			state.live = newIdentity
				? { identity: newIdentity, firstSeenAt: restartAt, lastSeenAt: restartAt }
				: null;
			state.pendingRestartReceiptId = null;
			store.writeState(state);
		} else {
			receipt.restart = {
				status: 'failed',
				at: restartAt,
				newIdentity: null,
				error: sanitizeCosReceiptText(outcome.error ?? 'restart returned false')
			};
		}
	} catch (error) {
		receipt.restart = {
			status: 'failed',
			at: restartAt,
			newIdentity: null,
			error: sanitizeCosReceiptText(error instanceof Error ? error.message : String(error))
		};
	}
	store.saveReceipt(receipt);
}

export async function mirrorPendingCosReceipts(
	store: CosExitReceiptStore,
	mirror: NonNullable<CosExitReceiptOptions['mirror']>,
	now: () => number,
	signal: AbortSignal
): Promise<void> {
	for (const receipt of store.listReceipts()) {
		if (receipt.mirror.status !== 'pending') continue;
		signal.throwIfAborted();
		try {
			await mirror(receipt, signal);
			receipt.mirror = {
				status: 'mirrored',
				mirroredAt: now(),
				attempts: receipt.mirror.attempts + 1,
				lastError: null
			};
		} catch (error) {
			receipt.mirror = {
				status: 'pending',
				mirroredAt: null,
				attempts: receipt.mirror.attempts + 1,
				lastError: sanitizeCosReceiptText(error instanceof Error ? error.message : String(error))
			};
		}
		store.saveReceipt(receipt);
	}
}
