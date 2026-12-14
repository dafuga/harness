// @harness-uid u_ccsgqw42px
import {
	DevicePairingService,
	RemoteFailure,
	randomId,
	type PendingPairing
} from '../../../../remote/src/index';
import type { BrowserApi } from '../../utils/browserApi';
import type { BrowserPairing } from './pairBrowserComputer.types';

export const browserClient = { kind: 'web', name: 'Web browser' } as const;

function pairingFetch(
	api: BrowserApi,
	signal: AbortSignal,
	path: string,
	pairingId: string
): typeof fetch {
	return (async (target: string | Request | URL, init?: RequestInit) => {
		signal.throwIfAborted();
		const operation = new URL(String(target)).pathname.split('/').at(-1);
		if (operation !== 'poll' && operation !== 'exchange')
			throw new RemoteFailure('failed', 'Invalid computer connection operation.');
		const body = JSON.parse(String(init?.body));
		const answer = await api.send('POST', `${path}/${pairingId}/${operation}`, body);
		return Response.json(answer);
	}) as typeof fetch;
}

// BrowserApi reports a network failure with status 0. Auth and pairing refusals stay terminal.
const transientPollStatuses = new Set<unknown>([0, 408, 500, 502, 503, 504]);

function keepPendingOnRelayFailure(error: unknown): 'requested' {
	if (error instanceof Error && 'status' in error && transientPollStatuses.has(error.status))
		return 'requested';
	throw error;
}

async function exchangeWhenApproved(
	pairing: DevicePairingService,
	pending: PendingPairing,
	signal: AbortSignal
) {
	const windowMs = 20_000;
	const deadline = Date.now() + windowMs;
	let timer: ReturnType<typeof setTimeout> | undefined;
	// An in-flight HTTP read can outlast the pairing window. Its late answer cannot start an exchange.
	const expiry = new Promise<'expired'>((resolve) => {
		timer = setTimeout(() => resolve('expired'), windowMs);
	});
	try {
		while (Date.now() < deadline) {
			signal.throwIfAborted();
			const status = await Promise.race([
				pairing.poll(pending).catch(keepPendingOnRelayFailure),
				expiry
			]);
			signal.throwIfAborted();
			const remaining = deadline - Date.now();
			if (remaining <= 0) break;
			if (status === 'approved') return pairing.exchange(pending);
			if (status !== 'requested') break;
			await new Promise((resolve) => setTimeout(resolve, Math.min(350, remaining)));
		}
		throw new RemoteFailure('failed', 'The computer did not accept the connection.');
	} finally {
		clearTimeout(timer);
	}
}

/** Pairs this browser with one computer of the signed-in account, and returns its credentials. */
export async function pairBrowserComputer(api: BrowserApi, pairing: BrowserPairing) {
	const { host, hostId, signal } = pairing;
	const path = `${host}/pairing`;
	const info = await api.get<{ hostId: string; origin: string; hostKey: string }>(path);
	signal.throwIfAborted();
	if (info.hostId !== hostId)
		throw new RemoteFailure('failed', 'The Hub answered for a different computer.');
	const pairingId = randomId();
	const service = new DevicePairingService({ fetch: pairingFetch(api, signal, path, pairingId) });
	const input = {
		...info,
		pairingId,
		code: '',
		deviceName: browserClient.name,
		platform: 'web' as const
	};
	const keys = await pairing.keys?.(hostId);
	signal.throwIfAborted();
	const pending = await service.requestAccount(
		input,
		info.hostKey,
		(body) => api.send('POST', path, { pairingId, ...body }).then(() => undefined),
		keys
	);
	return exchangeWhenApproved(service, pending, signal);
}
