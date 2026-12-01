// @harness-uid u_la3sco43bv
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Duplex } from 'node:stream';
import { WebSocketServer } from 'ws';
import { refuse, sendViewerPairing } from './container-viewer-gate-service/viewerPages';
import { sendViewerAsset } from './container-viewer-gate-service/sendViewerAsset';
import { pairedViewer } from './private-browser-viewer-service/pairedViewer';
import { privateScreen } from './private-browser-viewer-service/privateScreen';
import { sendPrivateViewer } from './private-browser-viewer-service/sendPrivateViewer';
import type {
	PrivateBrowserViewerConfig,
	PrivateBrowserViewerConnection
} from './PrivateBrowserViewerService.types';

/** A screen for one private request and one paired device, reached through the existing Access gate. */
export class PrivateBrowserViewerService {
	private readonly sockets = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 });
	private readonly server = createServer((request, response) => {
		void this.serve(request, response).catch(() => refuse(response, 503));
	});
	private requestId?: string;
	private connection?: PrivateBrowserViewerConnection;

	constructor(private readonly config: PrivateBrowserViewerConfig) {
		this.server.on('upgrade', (request, socket, head) => {
			void this.upgrade(request, socket, head).catch(() => socket.destroy());
		});
	}

	async listen(port: number): Promise<number> {
		await new Promise<void>((done, fail) => {
			this.server.once('error', fail);
			this.server.listen(port, '127.0.0.1', done);
		});
		return (this.server.address() as AddressInfo).port;
	}

	show(requestId: string): boolean {
		if (!this.config.gate.permitsInput(requestId, this.config.deviceId)) return false;
		this.requestId = requestId;
		return true;
	}

	async revoke(): Promise<void> {
		this.requestId = undefined;
		await this.connection?.stop();
	}

	async close(): Promise<void> {
		await this.revoke();
		this.server.closeAllConnections();
		if (this.server.listening) await new Promise<void>((done) => this.server.close(() => done()));
	}

	private async serve(request: IncomingMessage, response: ServerResponse): Promise<void> {
		const paired = await pairedViewer(request, this.config);
		if (!paired) return refuse(response, 403);
		const { admission, access, matches } = paired;
		if (request.method === 'GET' && request.url === '/' && access.status !== 'approved') {
			return sendViewerPairing(response, request.headers, admission, access);
		}
		const id = this.requestId;
		if (!matches || !id || !this.active(id)) return refuse(response, 403);
		return this.servePaired(request, response, id, admission.origin);
	}

	private async servePaired(
		request: IncomingMessage,
		response: ServerResponse,
		id: string,
		origin: string
	): Promise<void> {
		const { method, url: path } = request;
		if (method === 'POST') {
			if (!acceptsDone(request, id, origin)) return refuse(response, 403);
			const completed = await this.config.gate.finish(id, this.config.deviceId);
			response.writeHead(completed ? 204 : 409, { 'cache-control': 'no-store' }).end();
			return undefined;
		}
		if (method !== 'GET' || !path) return refuse(response, 403);
		if (path === '/' || path === '/viewer') return sendPrivateViewer(response, id);
		return sendViewerAsset(response, this.config.assets, new URL(path, origin).pathname);
	}

	private async upgrade(request: IncomingMessage, socket: Duplex, head: Buffer): Promise<void> {
		const paired = await pairedViewer(request, this.config);
		const id = this.requestId;
		if (
			!paired?.matches ||
			!id ||
			this.connection ||
			!this.active(id) ||
			request.url !== `/private/${id}/screen` ||
			request.headers.origin !== paired.admission.origin
		) {
			socket.end('HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n');
			return;
		}
		this.sockets.handleUpgrade(request, socket, head, (client) => {
			const connection = privateScreen(
				client,
				this.config.pipe(),
				() => this.active(id) && paired.current()
			);
			this.connection = connection;
			void connection.closed.then(() => {
				if (this.connection === connection) this.connection = undefined;
			});
		});
	}

	private active(id: string): boolean {
		return this.requestId === id && this.config.gate.permitsInput(id, this.config.deviceId);
	}
}

function acceptsDone(request: IncomingMessage, id: string, origin: string): boolean {
	return (
		request.url === `/private/${id}/done` &&
		request.headers.origin === origin &&
		!request.headers['transfer-encoding'] &&
		(request.headers['content-length'] ?? '0') === '0'
	);
}
