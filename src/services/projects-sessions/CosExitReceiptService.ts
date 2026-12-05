// @harness-uid u_ilzzsvyqti
import type {
	CosExitFailureMode,
	CosExitReceipt,
	CosExitReceiptOptions,
	CosReceiptTrackerState,
	CosSessionIdentity,
	CosSessionProbe
} from './CosExitReceiptService.types';
import {
	attemptCosRestart,
	mirrorPendingCosReceipts
} from './cos-exit-receipt-service/cosExitReceiptActions';
import { sanitizeCosReceiptText } from './cos-exit-receipt-service/cosExitReceiptSanitize';
import { CosExitReceiptStore } from './cos-exit-receipt-service/cosExitReceiptStore';
import {
	buildCosExitReceipt,
	classifyCosExit,
	mergeCosIdentity,
	processDroppedInPane
} from './cos-exit-receipt-service/cosExitReceiptTransitions';

interface CosExitRecordInput {
	failureMode: CosExitFailureMode;
	identity: CosSessionIdentity;
	exitStatus: number | null;
	exitSignal: number | null;
	deadAt: number | null;
	signal: AbortSignal;
}

export class CosExitReceiptService {
	private readonly store: CosExitReceiptStore;
	private readonly sessionName: string;
	private readonly now: () => number;

	constructor(private readonly options: CosExitReceiptOptions) {
		this.store = new CosExitReceiptStore(options.stateDirectory);
		this.sessionName = options.sessionName ?? 'cos';
		this.now = options.now ?? Date.now;
	}

	markIntentionalStop(input: {
		kind: 'stop' | 'handoff';
		reason: string;
		panePid?: number | null;
	}): void {
		this.store.writeIntentionalStop({
			version: 1,
			kind: input.kind,
			sessionName: this.sessionName,
			panePid: input.panePid ?? null,
			reason: sanitizeCosReceiptText(input.reason, 160) ?? input.kind,
			at: this.now()
		});
	}

	listReceipts(): CosExitReceipt[] {
		return this.store.listReceipts();
	}

	async tick(signal: AbortSignal): Promise<CosExitReceipt | null> {
		const state = this.store.readState(this.sessionName);
		const probe = await this.options.probe(signal);
		signal.throwIfAborted();
		const created = await this.handleProbe(state, probe, signal);
		if (this.options.mirror) {
			await mirrorPendingCosReceipts(this.store, this.options.mirror, this.now, signal);
		}
		return created ? (this.store.readReceipt(created.id) ?? created) : null;
	}

	private async handleProbe(
		state: CosReceiptTrackerState,
		probe: CosSessionProbe,
		signal: AbortSignal
	): Promise<CosExitReceipt | null> {
		if (probe.status === 'alive') {
			if (state.live && processDroppedInPane(state.live.identity, probe.identity)) {
				return this.recordExit(state, {
					failureMode: 'process_only',
					identity: state.live.identity,
					exitStatus: null,
					exitSignal: null,
					deadAt: null,
					signal
				});
			}
			this.recordAlive(state, probe.identity);
			return null;
		}
		if (!state.live) return null;
		const isDead = probe.status === 'pane_dead';
		return this.recordExit(state, {
			failureMode: isDead ? 'process_only' : 'whole_tmux_loss',
			identity: isDead
				? mergeCosIdentity(state.live.identity, probe.identity)
				: state.live.identity,
			exitStatus: isDead ? probe.exitStatus : null,
			exitSignal: isDead ? probe.exitSignal : null,
			deadAt: isDead ? probe.deadAt : null,
			signal
		});
	}

	private recordAlive(state: CosReceiptTrackerState, identity: CosSessionIdentity): void {
		const now = this.now();
		if (state.pendingRestartReceiptId) {
			const pending = this.store.readReceipt(state.pendingRestartReceiptId);
			if (pending?.restart.status === 'not_attempted') {
				pending.restart = { status: 'manual_reopen', at: now, newIdentity: identity, error: null };
				pending.mirror = { ...pending.mirror, status: 'pending' };
				this.store.saveReceipt(pending);
			}
			state.pendingRestartReceiptId = null;
		}
		state.live = { identity, firstSeenAt: state.live?.firstSeenAt ?? now, lastSeenAt: now };
		this.store.writeState(state);
	}

	private async recordExit(
		state: CosReceiptTrackerState,
		exit: CosExitRecordInput
	): Promise<CosExitReceipt> {
		const now = this.now();
		const decision = classifyCosExit(this.store.readIntentionalStop(), {
			sessionName: this.sessionName,
			panePid: exit.identity.panePid,
			now
		});
		if (decision.consumed) this.store.clearIntentionalStop();
		const receipt = buildCosExitReceipt({
			host: this.options.host,
			sessionName: this.sessionName,
			live: state.live!,
			...exit,
			...decision,
			now
		});
		this.store.saveReceipt(receipt);
		state.live = null;
		state.pendingRestartReceiptId = receipt.id;
		this.store.writeState(state);
		if (decision.classification === 'unexpected_disappearance' && this.options.restart) {
			const ctx = { state, receipt, now: this.now, signal: exit.signal };
			await attemptCosRestart(this.store, this.options, ctx);
		}
		return receipt;
	}
}
