// @harness-uid u_7763mfxmkn
import { setTimeout as delay } from 'node:timers/promises';
import type { TrackerWireValue } from './TrackerHubSyncService.types';
import type { TrackerSpokeLoopOptions, TrackerSpokeStatus } from './TrackerSpokeLoopService.types';
import { renewalFailure } from './tracker-node-service/TrackerNodeTransportError';
import type { TrackerSpokeRequest } from './TrackerSpokeSyncService.types';
import {
	createTrackerSpokeRequester,
	trackerMetaKeys,
	TrackerSpokeSyncService
} from './TrackerSpokeSyncService';

const pushInterval = 30_000;
const initialBackoff = 1000;
const maxBackoff = 60_000;

/** Drives one durable sync link until its owner asks it to stop. */
export class TrackerSpokeLoopService {
	private running = false;
	private hub: string | null = null;
	private requestPush?: () => void;
	private readonly state = newSpokeStatus();

	constructor(private readonly options: TrackerSpokeLoopOptions) {}

	get kind() {
		return this.options.link ?? 'hub';
	}

	get connected(): boolean {
		return this.state.connected;
	}

	status() {
		return { ...this.state, pending_push: pendingPushCount(this.options) };
	}

	upstream() {
		return this.options.endpoint?.host ?? this.hub;
	}

	kick(): void {
		this.requestPush?.();
	}

	async run(signal: AbortSignal): Promise<void> {
		if (this.running) throw new TypeError('Tracker spoke loop is already running');
		if (signal.aborted) return;
		this.running = true;
		try {
			await this.drive(signal);
		} finally {
			this.running = false;
			this.state.connected = false;
		}
	}

	private async drive(signal: AbortSignal): Promise<void> {
		const controller = new AbortController();
		const lifetime = AbortSignal.any([signal, controller.signal]);
		const wake = pushWake(this.options.pushIntervalMs ?? pushInterval, lifetime);
		const link = createSpokeSync(
			this.options,
			lifetime,
			() => this.state.connected,
			() => {
				this.state.lastPushOk = this.timestamp();
			}
		);
		this.requestPush = wake.request;
		const unsubscribe = this.options.store.subscribe(wake.request);
		const workers = [this.push(link, wake.wait, lifetime), this.pull(link, lifetime)];
		try {
			await Promise.all(workers);
		} finally {
			controller.abort();
			await Promise.allSettled(workers);
			this.requestPush = undefined;
			unsubscribe();
		}
	}

	private async push(
		link: TrackerSpokeSyncService,
		wait: () => Promise<void>,
		signal: AbortSignal
	): Promise<void> {
		while (!signal.aborted) {
			await wait();
			if (signal.aborted) return;
			try {
				await link.push();
			} catch (error) {
				if (!signal.aborted) this.noteError('push', error);
			}
		}
	}

	private async pull(link: TrackerSpokeSyncService, signal: AbortSignal): Promise<void> {
		let backoff = initialBackoff;
		while (!signal.aborted) {
			try {
				const result = await link.pull();
				if (result.status === 'reset') await link.push();
				if (result.status === 'applied') this.notePull(result, signal);
				backoff = initialBackoff;
			} catch (error) {
				if (signal.aborted) return;
				this.noteError('pull', error);
				await delay(backoff, undefined, { signal }).catch(() => {});
				backoff = Math.min(backoff * 2, maxBackoff);
			}
		}
	}

	private notePull(
		{ hub, duePolicy }: { hub: string; duePolicy?: TrackerWireValue },
		signal: AbortSignal
	): void {
		if (duePolicy !== undefined) this.options.onDuePolicy?.(duePolicy, signal);
		this.hub = hub;
		this.state.connected = true;
		this.state.lastError = null;
		this.state.lastPullOk = this.timestamp();
	}

	private noteError(direction: 'push' | 'pull', error: unknown): void {
		this.state.connected = false;
		this.state.lastError = `${direction} failed`;
		this.options.onError?.(direction, error);
	}

	private timestamp(): string {
		return new Date((this.options.now ?? Date.now)()).toISOString();
	}
}

function createSpokeSync(
	options: TrackerSpokeLoopOptions,
	lifetime: AbortSignal,
	isConnected: () => boolean,
	onPushAcknowledged: () => void
) {
	return new TrackerSpokeSyncService({
		...options,
		onPushAcknowledged,
		transport: async (request) => {
			lifetime.throwIfAborted();
			const response = await options.transport(request, lifetime).catch((error: unknown) => {
				if (!isConnected()) throw error;
				return retrySync(options, request, lifetime, error);
			});
			lifetime.throwIfAborted();
			return response;
		}
	});
}

function pendingPushCount({ store, relayOps, link, nodeScoped }: TrackerSpokeLoopOptions): number {
	const peer = link === 'peer';
	const { push, replay } = trackerMetaKeys(peer ? 'peer_' : '');
	const relayAll = !nodeScoped && ((relayOps ?? peer) || store.getMeta(replay) === '1');
	return store.countOpsSince(Number(store.getMeta(push)), relayAll ? undefined : store.node);
}

function newSpokeStatus(): TrackerSpokeStatus {
	return { connected: false, lastPullOk: null, lastPushOk: null, lastError: null };
}

function pushWake(interval: number, signal: AbortSignal) {
	let pending = true;
	let resume: (() => void) | undefined;
	return {
		request: () => {
			pending = true;
			resume?.();
		},
		wait: async () => {
			if (!pending && !signal.aborted) {
				await new Promise<void>((resolve) => {
					const finish = () => {
						clearTimeout(timer);
						signal.removeEventListener('abort', finish);
						resume = undefined;
						resolve();
					};
					const timer = setTimeout(finish, interval);
					resume = finish;
					signal.addEventListener('abort', finish, { once: true });
				});
			}
			pending = false;
		}
	};
}

// A transient long-poll failure would immediately revoke the primary's jobs.
// Re-sign one non-waiting read or replay the same journal batch. Never retry a permit.
function retrySync(
	options: TrackerSpokeLoopOptions,
	request: TrackerSpokeRequest,
	signal: AbortSignal,
	error: unknown
) {
	signal.throwIfAborted();
	if (options.store.node !== 'daniel-primary-mbp' || !options.nodeScoped || options.link !== 'hub')
		throw error;
	const pull = request.method === 'GET' && request.pathAndQuery.startsWith('/sync/pull?');
	const push = request.method === 'POST' && request.pathAndQuery === '/sync/push';
	if ((!pull && !push) || !renewalFailure(error).retry) throw error;
	const send = createTrackerSpokeRequester({
		...options,
		transport: (retry) => options.transport(retry, signal)
	});
	const pathAndQuery = pull
		? request.pathAndQuery.replace(/&wait=\d+$/, '&wait=0')
		: request.pathAndQuery;
	return send({ method: request.method, pathAndQuery, body: request.body }, 2000);
}
