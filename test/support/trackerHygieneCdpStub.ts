import { randomBytes, randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { WebSocketServer, type WebSocket } from 'ws';

interface StubTarget {
	targetId: string;
	url: string;
	hidden: boolean;
	owner?: WebSocket;
}

export interface StubCdpOptions {
	failCreate?: boolean;
	failNavigate?: boolean;
}

export interface StubCdpServer {
	origin: string;
	browserId: string;
	targets: () => { targetId: string; url: string }[];
	createCalls: Record<string, unknown>[];
	close: () => Promise<void>;
}

export async function startStubCdpServer(options: StubCdpOptions = {}): Promise<StubCdpServer> {
	const browserId = randomUUID();
	const targets = new Map<string, StubTarget>();
	const createCalls: Record<string, unknown>[] = [];
	const server = createServer((req, res) => {
		if (req.url === '/json/version') {
			const port = (server.address() as AddressInfo).port;
			res.writeHead(200, { 'content-type': 'application/json' });
			res.end(
				JSON.stringify({
					webSocketDebuggerUrl: `ws://127.0.0.1:${port}/devtools/browser/${browserId}`
				})
			);
			return;
		}
		res.writeHead(404);
		res.end();
	});
	const wss = new WebSocketServer({ server });
	attachCdpHandlers(wss, { browserId, targets, createCalls, options });
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
	const port = (server.address() as AddressInfo).port;
	return {
		origin: `http://127.0.0.1:${port}`,
		browserId,
		targets: () => [...targets.values()].map(({ targetId, url }) => ({ targetId, url })),
		createCalls,
		close: () => closeStubServer(wss, server)
	};
}

function attachCdpHandlers(
	wss: WebSocketServer,
	state: {
		browserId: string;
		targets: Map<string, StubTarget>;
		createCalls: Record<string, unknown>[];
		options: StubCdpOptions;
	}
) {
	wss.on('connection', (socket, req) => {
		const path = req.url ?? '';
		if (path === `/devtools/browser/${state.browserId}`) {
			handleBrowserSocket(socket, state);
			return;
		}
		const match = /^\/devtools\/page\/([a-f0-9]{32})$/i.exec(path);
		if (match && state.targets.has(match[1])) {
			handlePageSocket(socket, state.targets.get(match[1])!, state.options);
			return;
		}
		socket.close();
	});
}

function handleBrowserSocket(
	socket: WebSocket,
	state: {
		targets: Map<string, StubTarget>;
		createCalls: Record<string, unknown>[];
		options: StubCdpOptions;
	}
) {
	const sessions = new Map<string, string>();
	socket.on('close', () => {
		for (const [id, item] of state.targets) {
			if (item.hidden && item.owner === socket) state.targets.delete(id);
		}
	});
	socket.on('message', (raw) => {
		const msg = JSON.parse(String(raw)) as {
			id: number;
			method: string;
			params?: Record<string, unknown>;
			sessionId?: string;
		};
		replyBrowserMessage(socket, msg, state, sessions);
	});
}

function replyBrowserMessage(
	socket: WebSocket,
	msg: { id: number; method: string; params?: Record<string, unknown>; sessionId?: string },
	state: {
		targets: Map<string, StubTarget>;
		createCalls: Record<string, unknown>[];
		options: StubCdpOptions;
	},
	sessions: Map<string, string>
) {
	const params = msg.params ?? {};
	if (msg.method === 'Target.createTarget') {
		state.createCalls.push(params);
		if (state.options.failCreate) {
			return sendError(socket, msg.id, -32000, 'Target creation rejected');
		}
		if (params.hidden === true && 'newWindow' in params) {
			return sendError(socket, msg.id, -32602, 'Hidden target cannot be created in a new window');
		}
		const targetId = randomBytes(16).toString('hex');
		state.targets.set(targetId, {
			targetId,
			url: String(params.url ?? 'about:blank'),
			hidden: params.hidden === true,
			owner: socket
		});
		return sendResult(socket, msg.id, { targetId });
	}
	if (msg.method === 'Target.getTargets') {
		const targetInfos = [...state.targets.values()].map(({ targetId, url }) => ({ targetId, url }));
		return sendResult(socket, msg.id, { targetInfos });
	}
	if (msg.method === 'Target.closeTarget') {
		const id = String(params.targetId ?? '');
		const existed = state.targets.delete(id);
		return sendResult(socket, msg.id, { success: existed });
	}
	if (msg.method === 'Target.attachToTarget') {
		const id = String(params.targetId ?? '');
		if (!state.targets.has(id)) return sendError(socket, msg.id, -32000, 'No such target');
		const sessionId = randomUUID();
		sessions.set(sessionId, id);
		return sendResult(socket, msg.id, { sessionId });
	}
	if (msg.method === 'Target.detachFromTarget') {
		sessions.delete(String(params.sessionId ?? ''));
		return sendResult(socket, msg.id, {});
	}
	if (msg.method === 'Page.navigate' && msg.sessionId) {
		const target = state.targets.get(sessions.get(msg.sessionId) ?? '');
		if (!target || state.options.failNavigate) {
			return sendError(socket, msg.id, -32000, 'Navigation failed');
		}
		target.url = String(params.url ?? target.url);
		return sendResult(socket, msg.id, { frameId: 'frame-1' });
	}
	sendError(socket, msg.id, -32601, 'Unknown method');
}

function handlePageSocket(socket: WebSocket, target: StubTarget, options: StubCdpOptions) {
	socket.on('message', (raw) => {
		const msg = JSON.parse(String(raw)) as {
			id: number;
			method: string;
			params?: Record<string, unknown>;
		};
		if (msg.method === 'Page.navigate') {
			if (options.failNavigate) return sendError(socket, msg.id, -32000, 'Navigation failed');
			target.url = String(msg.params?.url ?? target.url);
			return sendResult(socket, msg.id, { frameId: 'frame-1' });
		}
		sendResult(socket, msg.id, {});
	});
}

function sendResult(socket: WebSocket, id: number, result: Record<string, unknown>) {
	socket.send(JSON.stringify({ id, result }));
}

function sendError(socket: WebSocket, id: number, code: number, message: string) {
	socket.send(JSON.stringify({ id, error: { code, message } }));
}

async function closeStubServer(wss: WebSocketServer, server: Server) {
	for (const client of wss.clients) client.terminate();
	await new Promise<void>((resolve) => wss.close(() => resolve()));
	await new Promise<void>((resolve) => server.close(() => resolve()));
}
