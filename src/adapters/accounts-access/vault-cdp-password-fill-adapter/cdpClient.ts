// @harness-uid u_ycgehoywmk
import WebSocket from 'ws';
import { ExpectedCliError } from '../../../core/development-tooling/errors';
import { siteMatchesHost } from '../../../utils/accounts-access/vaultPasswordPolicy';
import type { CdpTargetDescriptor } from '../VaultCdpPasswordFillAdapter.types';

interface PendingCall {
	resolve: (value: unknown) => void;
	reject: (error: ExpectedCliError) => void;
}

/** Minimal script-only CDP client over WebSocket with zero trace/log output of params. */
export class CdpPageClient {
	private nextId = 0;
	private readonly pending = new Map<number, PendingCall>();

	private constructor(private readonly ws: WebSocket) {
		ws.on('message', (data) => this.handleMessage(String(data)));
		ws.on('close', () =>
			this.rejectAll(new ExpectedCliError('CDP connection closed unexpectedly.'))
		);
		ws.on('error', () => this.rejectAll(new ExpectedCliError('CDP connection error.')));
	}

	static async connect(wsUrl: string, timeoutMs = 8_000): Promise<CdpPageClient> {
		const ws = new WebSocket(wsUrl, { handshakeTimeout: timeoutMs });
		await new Promise<void>((resolve, reject) => {
			ws.once('open', () => resolve());
			ws.once('error', () => reject(new ExpectedCliError('Could not connect to CDP endpoint.')));
		});
		return new CdpPageClient(ws);
	}

	async send<T = Record<string, unknown>>(
		method: string,
		params: Record<string, unknown> = {}
	): Promise<T> {
		const id = ++this.nextId;
		return new Promise<T>((resolve, reject) => {
			this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
			this.ws.send(JSON.stringify({ id, method, params }), (error) => {
				if (!error) return;
				this.pending.delete(id);
				reject(new ExpectedCliError(`CDP send failed for ${method}.`));
			});
		});
	}

	async evaluate<T>(expression: string): Promise<T> {
		const res = await this.send<{
			result?: { value?: T };
			exceptionDetails?: { text?: string };
		}>('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: false });
		if (res.exceptionDetails) {
			throw new ExpectedCliError('CDP page evaluation failed during password field check.');
		}
		return res.result?.value as T;
	}

	async close(): Promise<void> {
		this.pending.clear();
		if (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING) {
			this.ws.close();
		}
	}

	private handleMessage(raw: string): void {
		let msg: { id?: number; result?: unknown; error?: { message?: string } };
		try {
			msg = JSON.parse(raw) as typeof msg;
		} catch {
			return;
		}
		if (typeof msg.id !== 'number') return;
		const call = this.pending.get(msg.id);
		if (!call) return;
		this.pending.delete(msg.id);
		if (msg.error) call.reject(new ExpectedCliError('CDP protocol call was rejected.'));
		else call.resolve(msg.result ?? {});
	}

	private rejectAll(error: ExpectedCliError): void {
		for (const call of this.pending.values()) call.reject(error);
		this.pending.clear();
	}
}

/** Resolves a page target WebSocket URL matching the requested site from an HTTP or WS CDP endpoint. */
export async function resolveCdpPageTarget(
	browserEndpoint: string,
	site: string,
	targetFilter?: string
): Promise<{ targetId: string; wsUrl: string; hostname: string }> {
	if (browserEndpoint.startsWith('ws://') || browserEndpoint.startsWith('wss://')) {
		return { targetId: 'direct-ws', wsUrl: browserEndpoint, hostname: site };
	}
	const listUrl = new URL('/json/list', browserEndpoint).toString();
	let targets: CdpTargetDescriptor[];
	try {
		const response = await fetch(listUrl, { signal: AbortSignal.timeout(5_000) });
		if (!response.ok) {
			throw new ExpectedCliError('Could not list tabs from CDP browser endpoint.');
		}
		targets = (await response.json()) as CdpTargetDescriptor[];
	} catch {
		throw new ExpectedCliError('Could not list tabs from CDP browser endpoint.');
	}
	const pages = targets.filter(
		(t) => t.type === 'page' && typeof t.webSocketDebuggerUrl === 'string'
	);
	const matched = pages.filter((t) => matchesTarget(t, site, targetFilter));
	if (matched.length === 0) {
		throw new ExpectedCliError(`No open browser tab matches site ${site}.`);
	}
	if (matched.length > 1) {
		throw new ExpectedCliError(
			`Multiple browser tabs match site ${site}. Pass --target <id-or-url> to select one.`
		);
	}
	const chosen = matched[0];
	return {
		targetId: chosen.id,
		wsUrl: chosen.webSocketDebuggerUrl ?? '',
		hostname: new URL(chosen.url).hostname
	};
}

function matchesTarget(target: CdpTargetDescriptor, site: string, filter?: string): boolean {
	try {
		const url = new URL(target.url);
		if (!siteMatchesHost(site, url.hostname)) return false;
		if (!filter) return true;
		return target.id === filter || target.url.includes(filter);
	} catch {
		return false;
	}
}
