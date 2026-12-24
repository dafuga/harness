import { randomUUID } from 'node:crypto';
import type {
	PrivateBrowserCleanup,
	PrivateBrowserEnd,
	PrivateBrowserHold,
	PrivateBrowserLease,
	PrivateBrowserPreparation,
	PrivateBrowserReceipt,
	PrivateBrowserRequest
} from '../PrivateBrowserGateService.types';

const privateWindowMs = 5 * 60_000;
const extendFromMs = 60_000;

export function authorizesInput(
	window: PrivateBrowserRequest | undefined,
	requestId: string,
	deviceId: string
): boolean {
	return (
		window?.requestId === requestId &&
		window.deviceId === deviceId &&
		!window.native &&
		performance.now() < window.expiresAt
	);
}

/** The hold is stored before the person gets control, so a restart cannot forget it. */
export function admits(window: PrivateBrowserRequest, prepared: boolean, hold: PrivateBrowserHold) {
	return prepared && performance.now() < window.expiresAt && hold.keep();
}

export function stopBrowserOperations(
	reads: ReadonlyMap<AbortController, Promise<unknown>>,
	window: PrivateBrowserRequest | undefined
) {
	if (window) {
		clearTimeout(window.expiry);
		window.preparation.abort();
	}
	for (const read of reads.keys()) read.abort();
	window?.native?.controller.abort();
	return Promise.allSettled([...reads.values(), window?.drained, window?.native?.drained]);
}

export function openWindow(
	deviceId: string,
	work: {
		reads: ReadonlyMap<AbortController, Promise<unknown>>;
		held: boolean;
		prepare?: PrivateBrowserPreparation;
	},
	expire: (requestId: string) => void
): PrivateBrowserRequest {
	const requestId = randomUUID();
	for (const read of work.reads.keys()) read.abort();
	const preparation = new AbortController();
	return {
		requestId,
		deviceId,
		expiresAt: performance.now() + privateWindowMs,
		expiry: expireAfter(privateWindowMs, () => expire(requestId)),
		extended: false,
		held: work.held,
		preparation,
		drained: prepareWindow(work.reads.values(), preparation.signal, work.prepare)
	};
}

function expireAfter(milliseconds: number, expire: () => void) {
	const expiry = setTimeout(expire, milliseconds);
	expiry.unref();
	return expiry;
}

async function prepareWindow(
	reads: Iterable<Promise<unknown>>,
	signal: AbortSignal,
	prepare?: PrivateBrowserPreparation
): Promise<boolean> {
	await Promise.allSettled(reads);
	try {
		signal.throwIfAborted();
		await prepare?.(signal);
		return !signal.aborted;
	} catch {
		return false;
	}
}

async function dispose(
	cleanup: PrivateBrowserCleanup,
	verify: boolean
): Promise<'disposed' | 'unverified' | 'failed'> {
	try {
		await cleanup.revokeInput();
		await cleanup.disposeForm();
		return !verify || (await cleanup.verifyResult()) ? 'disposed' : 'unverified';
	} catch {
		return 'failed';
	}
}

function outcome(ready: boolean, verified: boolean): PrivateBrowserReceipt['outcome'] {
	if (!ready) return 'blocked';
	return verified ? 'completed' : 'aborted';
}

/** Time left for the device in control. */
export function leaseOf(window?: PrivateBrowserRequest): PrivateBrowserLease | undefined {
	if (!window) return undefined;
	const endsInMs = window.expiresAt - performance.now();
	return { endsInMs, extendable: !window.extended && endsInMs <= extendFromMs };
}

export function extendWindow(
	window: PrivateBrowserRequest | undefined,
	expire: () => void
): boolean {
	const lease = leaseOf(window);
	if (!window || !lease?.extendable) return false;
	clearTimeout(window.expiry);
	window.expiry = expireAfter(lease.endsInMs + privateWindowMs, expire);
	window.expiresAt += privateWindowMs;
	window.extended = true;
	return true;
}

/** Live viewer input is revoked before the executor opens a sealed field. */
export async function sealedInput(
	window: PrivateBrowserRequest,
	revokeInput: () => Promise<void>,
	operation: (signal: AbortSignal) => Promise<void>
): Promise<boolean> {
	const controller = new AbortController();
	const drained = Promise.resolve().then(async () => {
		await revokeInput();
		controller.signal.throwIfAborted();
		await operation(controller.signal);
	});
	window.native = { controller, drained };
	return drained.then(
		() => {
			window.native = undefined;
			return true;
		},
		() => false
	);
}

/** One reviewed read. Its output counts only when nothing stopped it. */
export async function runRead<T>(
	reads: Map<AbortController, Promise<unknown>>,
	operation: (signal: AbortSignal) => Promise<T>
): Promise<T | undefined> {
	const control = new AbortController();
	const pending = Promise.resolve()
		.then(() => (control.signal.aborted ? undefined : operation(control.signal)))
		.catch(() => undefined);
	reads.set(control, pending);
	const result = await pending;
	reads.delete(control);
	return control.signal.aborted ? undefined : result;
}

/** Cleans up after a window and says how it ended. */
export async function settle(
	cleanup: PrivateBrowserCleanup,
	hold: PrivateBrowserHold,
	end: PrivateBrowserEnd
) {
	const { verify, cancelled, requestId, step } = end;
	const result = await dispose(cleanup, verify);
	if (verify && result === 'disposed') hold.release();
	const complete = result === 'disposed' || (cancelled && result === 'unverified');
	// Its own failure must not leave the gate waiting for ever.
	await step?.().catch(() => undefined);
	const receipt = requestId ? { requestId, outcome: outcome(complete, !cancelled) } : undefined;
	return { result, complete, receipt };
}
