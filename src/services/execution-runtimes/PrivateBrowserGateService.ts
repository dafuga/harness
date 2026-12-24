// @harness-uid u_uhsrsey7pi
import {
	authorizesInput,
	dispose,
	extendWindow,
	leaseOf,
	openWindow,
	outcome,
	runRead,
	sealedInput,
	stopBrowserOperations
} from './private-browser-gate-service/privateWindow';
import type {
	PrivateBrowserCleanup,
	PrivateBrowserHold,
	PrivateBrowserEnd,
	PrivateBrowserLease,
	PrivateBrowserPhase,
	PrivateBrowserPreparation,
	PrivateBrowserReceipt,
	PrivateBrowserRequest
} from './PrivateBrowserGateService.types';

/** Executor-only admission for one protected browser. The caller supplies authenticated device identities. */
export class PrivateBrowserGateService {
	private phase: PrivateBrowserPhase = 'blocked';
	private readonly reads = new Map<AbortController, Promise<unknown>>();
	private active?: PrivateBrowserRequest;
	private lastReceipt?: PrivateBrowserReceipt;
	private disposing?: Promise<boolean>;
	private stopped?: Promise<boolean>;

	constructor(
		private readonly cleanup: PrivateBrowserCleanup,
		private readonly hold: PrivateBrowserHold
	) {}

	status(): PrivateBrowserPhase {
		return this.phase === 'ready' && this.hold.held ? 'verification-required' : this.phase;
	}

	receipt(): PrivateBrowserReceipt | undefined {
		return this.lastReceipt;
	}

	/** Start closed on boot and after failed cleanup, including when Chrome survived the executor. */
	async recover(): Promise<boolean> {
		if (this.phase !== 'blocked' || this.stopped) return false;
		return this.drainAndDispose();
	}

	/** Stop all admission and drain browser work before the executor exits. */
	close(): Promise<boolean> {
		this.stopped ??= this.disposing ?? this.drainAndDispose(this.active, false);
		return this.stopped;
	}

	/** The executor invokes reviewed reads here and owns their connections and teardown. */
	async read<T>(operation: (signal: AbortSignal) => Promise<T>): Promise<T | undefined> {
		if (this.status() !== 'ready' || this.reads.size !== 0) return undefined;
		const result = await runRead(this.reads, operation);
		return this.status() === 'ready' ? result : undefined;
	}

	async request(deviceId: string, prepare?: PrivateBrowserPreparation) {
		if (this.phase !== 'ready' || !deviceId) return undefined;
		this.phase = 'draining';
		const work = { reads: this.reads.values(), held: this.hold.held, prepare };
		const window = openWindow(deviceId, work, (id) => void this.cancel(id));
		this.active = window;
		for (const read of this.reads.keys()) read.abort();
		const prepared = await window.drained;
		if (this.phase !== 'draining' || this.active !== window) return undefined;
		// Stored before the person gets control, so a restart cannot forget it.
		if (!prepared || performance.now() >= window.expiresAt || !this.hold.keep()) {
			await this.cancel(window.requestId);
			return undefined;
		}
		this.phase = 'private';
		return { requestId: window.requestId };
	}

	permitsInput(requestId: string, deviceId: string): boolean {
		return this.phase === 'private' && authorizesInput(this.active, requestId, deviceId);
	}

	/** Time left for the device in control. */
	lease(requestId: string, deviceId: string): PrivateBrowserLease | undefined {
		return this.permitsInput(requestId, deviceId) ? leaseOf(this.active) : undefined;
	}

	/** Five more minutes, once, and only in the last minute. */
	extend(requestId: string, deviceId: string): boolean {
		const permitted = this.permitsInput(requestId, deviceId);
		return permitted && extendWindow(this.active, () => void this.cancel(requestId));
	}

	/** Revokes live viewer input before the executor opens a sealed field. */
	async nativeInput(requestId: string, deviceId: string, operation: PrivateBrowserPreparation) {
		const window = this.active;
		if (!window || !this.permitsInput(requestId, deviceId)) return false;
		const done = await sealedInput(window, () => this.cleanup.revokeInput(), operation);
		if (this.active !== window) return false;
		if (done && performance.now() < window.expiresAt) return this.drainAndDispose(window, true);
		await this.cancel(requestId);
		return false;
	}

	async finish(requestId: string, deviceId: string): Promise<boolean> {
		return this.permitsInput(requestId, deviceId) && this.drainAndDispose(this.active, true);
	}

	async cancel(requestId: string): Promise<boolean> {
		if (this.active?.requestId !== requestId) return false;
		return this.drainAndDispose(this.active, this.phase === 'private' && !this.active.held, true);
	}

	/** The connection of the device in control is gone. The agent stays held until a person returns. */
	async drop(requestId: string, deviceId: string): Promise<boolean> {
		if (this.active?.requestId !== requestId || this.active.deviceId !== deviceId) return false;
		return this.drainAndDispose(this.active, false);
	}

	private drainAndDispose(window?: PrivateBrowserRequest, verify = false, cancelled = !verify) {
		this.phase = 'disposing';
		this.active = undefined;
		const end = { verify, cancelled, requestId: window?.requestId };
		return (this.disposing = this.clean(stopBrowserOperations(this.reads, window), end));
	}

	private async clean(drained: Promise<unknown>, end: PrivateBrowserEnd) {
		const { verify, cancelled, requestId } = end;
		await drained;
		const result = await dispose(this.cleanup, verify);
		const complete = result === 'disposed' || (cancelled && result === 'unverified');
		if (verify && result === 'disposed') this.hold.release();
		this.disposing = undefined;
		if (requestId) this.lastReceipt = { requestId, outcome: outcome(complete, !cancelled) };
		this.phase = result !== 'failed' && !this.stopped ? 'ready' : 'blocked';
		return complete;
	}
}
