// @harness-uid u_2gqbg52t3o
import { once } from 'node:events';
import { chmodSync, rmSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { isAbsolute } from 'node:path';
import { ExpectedCliError } from '../../core/development-tooling/errors';
import type { BrowserTask } from '../../../packages/remote/src/models/networking-security/RemoteBrowser.types';
import type { PrivateBrowserAgentAdapterConfig } from './PrivateBrowserAgentAdapter.types';
import { openTask } from './private-browser-agent-adapter/openTask';
import { sessionReply } from './private-browser-agent-adapter/sessionReply';

/** Executor-owned Unix API for reviewed agent operations. It never exposes a browser stream. */
export class PrivateBrowserAgentAdapter {
	private readonly server: Server;

	constructor(private readonly config: PrivateBrowserAgentAdapterConfig) {
		this.server = createServer(
			{ maxHeaderSize: 4096, requestTimeout: 5000, headersTimeout: 5000 },
			(request, response) => void this.handle(request, response)
		);
		this.server.on('upgrade', (_request, socket) => socket.destroy());
		this.server.on('connect', (_request, socket) => socket.destroy());
	}

	async listen(): Promise<void> {
		const { agentUid, socketPath } = this.config;
		if (!isAbsolute(socketPath) || Buffer.byteLength(socketPath) > 103) {
			throw new ExpectedCliError('Private browser requires a short, absolute Unix socket path.');
		}
		if (!Number.isSafeInteger(agentUid) || agentUid <= 0 || agentUid === process.getuid?.()) {
			throw new ExpectedCliError('Private browser requires a distinct, non-root agent UID.');
		}
		const listening = once(this.server, 'listening');
		this.server.listen(socketPath);
		await listening;
		try {
			chmodSync(socketPath, 0o660);
		} catch {
			await this.close();
			throw new ExpectedCliError('Could not restrict the private browser socket.');
		}
	}

	async close(): Promise<void> {
		if (!this.server.listening) return;
		await new Promise<void>((resolve) => {
			this.server.close(() => resolve());
			this.server.closeAllConnections();
		});
		rmSync(this.config.socketPath, { force: true });
	}

	private async handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
		const { agentUid, peerUid } = this.config;
		try {
			if (peerUid(request.socket) !== agentUid) return send(response, 403, { error: 'Forbidden' });
			const task = await openTask(request);
			if (!task) return send(response, 400, { error: 'Body not allowed' });
			return await this.route(request, response, task);
		} catch {
			return send(response, 500, { error: 'Private browser error' });
		}
	}

	private async route(
		{ method, url }: IncomingMessage,
		response: ServerResponse,
		task: BrowserTask
	): Promise<void> {
		if (method === 'GET' && url === '/status') {
			return send(response, 200, await this.status());
		}
		const session = await sessionReply(this.config, { method, url, task });
		if (session) return send(response, ...session);
		if (method === 'POST' && url === '/private-entry') {
			const receipt = await this.requestPrivateEntry();
			if (receipt) return send(response, 202, receipt);
			return send(response, 409, { error: 'Private entry unavailable' });
		}
		if (method === 'POST' && url === '/read') {
			return this.read(response);
		}
		return send(response, 404, { error: 'Unknown route' });
	}

	private async read(response: ServerResponse): Promise<void> {
		const { gate, reviewedRead, viewers } = this.config;
		const result = await gate.read(reviewedRead);
		viewers?.afterRead();
		if (result !== undefined && gate.status() === 'ready') return send(response, 200, { result });
		return send(response, 409, { error: 'Read unavailable' });
	}

	private async status(): Promise<object> {
		const { gate, profile, viewers } = this.config;
		const seen = viewers && { viewers: viewers.state() };
		const report = { phase: gate.status(), receipt: gate.receipt(), ...seen };
		return profile ? { ...report, profile: await profile.status() } : report;
	}

	private async requestPrivateEntry(): Promise<{ requestId: string } | undefined> {
		const { gate, deviceId, nativeEntry, viewerEntry } = this.config;
		// Without a reviewed field nobody gets control, so there is no page to check afterwards.
		const reviewed = async () => {
			if (!nativeEntry.reviewedField()) throw new Error('No reviewed field.');
		};
		const receipt = await gate.request(deviceId, viewerEntry?.prepare ?? reviewed);
		if (!receipt) return undefined;
		try {
			if (viewerEntry) {
				if (
					(await viewerEntry.show(receipt.requestId)) &&
					gate.permitsInput(receipt.requestId, deviceId)
				)
					return receipt;
			} else if (await offerNativeEntry(nativeEntry, receipt.requestId, deviceId)) {
				return receipt;
			}
		} catch {
			// The reviewed field may have disappeared. Dispose of the private window before replying.
		}
		await gate.cancel(receipt.requestId);
		return undefined;
	}
}

function offerNativeEntry(
	nativeEntry: PrivateBrowserAgentAdapterConfig['nativeEntry'],
	requestId: string,
	deviceId: string
) {
	const scope = nativeEntry.reviewedField();
	if (!scope) return undefined;
	return scope.action === 'fill-card'
		? nativeEntry.delivery.offerCard(requestId, deviceId, scope)
		: nativeEntry.delivery.offer(requestId, deviceId, scope);
}

function send(response: ServerResponse, status: number, body: object): void {
	const json = JSON.stringify(body);
	response.writeHead(status, {
		'Content-Type': 'application/json',
		'Cache-Control': 'no-store',
		Connection: 'close'
	});
	response.end(json);
}
