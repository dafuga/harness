import { randomBytes, randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { WebSocketServer, type WebSocket } from 'ws';
import type {
	CdpRequest,
	StubCdpOptions,
	StubCdpServer,
	StubState,
	StubTarget
} from './trackerHygieneCdpStub.types';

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

function attachCdpHandlers(wss: WebSocketServer, state: StubState) {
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

function handleBrowserSocket(socket: WebSocket, state: StubState) {
	const sessions = new Map<string, string>();
	socket.on('close', () => {
		for (const [id, item] of state.targets) {
			if (item.hidden && item.owner === socket) state.targets.delete(id);
		}
	});
	socket.on('message', (raw) => {
		const msg = JSON.parse(String(raw)) as CdpRequest;
		replyBrowserMessage(socket, msg, state, sessions);
	});
}

function replyBrowserMessage(
	socket: WebSocket,
	msg: CdpRequest,
	state: StubState,
	sessions: Map<string, string>
) {
	if (msg.method === 'Target.createTarget') {
		handleCreateTarget(socket, msg, state);
	} else if (msg.method === 'Target.getTargets') {
		const targetInfos = [...state.targets.values()].map(({ targetId, url }) => ({ targetId, url }));
		sendResult(socket, msg.id, { targetInfos });
	} else if (msg.method === 'Target.closeTarget') {
		const existed = state.targets.delete(String(msg.params?.targetId ?? ''));
		sendResult(socket, msg.id, { success: existed });
	} else {
		handleSessionMethod(socket, msg, state, sessions);
	}
}

function handleCreateTarget(socket: WebSocket, msg: CdpRequest, state: StubState) {
	const params = msg.params ?? {};
	state.createCalls.push(params);
	if (state.options.failCreate) {
		sendError(socket, msg.id, -32000, 'Target creation rejected');
		return;
	}
	if (params.hidden === true && 'newWindow' in params) {
		sendError(socket, msg.id, -32602, 'Hidden target cannot be created in a new window');
		return;
	}
	const targetId = randomBytes(16).toString('hex');
	state.targets.set(targetId, {
		targetId,
		url: String(params.url ?? 'about:blank'),
		hidden: params.hidden === true,
		owner: socket
	});
	sendResult(socket, msg.id, { targetId });
}

function handleSessionMethod(
	socket: WebSocket,
	msg: CdpRequest,
	state: StubState,
	sessions: Map<string, string>
) {
	const params = msg.params ?? {};
	if (msg.method === 'Target.attachToTarget') {
		const id = String(params.targetId ?? '');
		if (!state.targets.has(id)) {
			sendError(socket, msg.id, -32000, 'No such target');
			return;
		}
		const sessionId = randomUUID();
		sessions.set(sessionId, id);
		sendResult(socket, msg.id, { sessionId });
		return;
	}
	if (msg.method === 'Target.detachFromTarget') {
		sessions.delete(String(params.sessionId ?? ''));
		sendResult(socket, msg.id, {});
		return;
	}
	if (msg.method === 'Page.navigate' && msg.sessionId) {
		handleSessionNavigate(socket, msg, state, sessions);
		return;
	}
	sendError(socket, msg.id, -32601, 'Unknown method');
}

function handleSessionNavigate(
	socket: WebSocket,
	msg: CdpRequest,
	state: StubState,
	sessions: Map<string, string>
) {
	const target = state.targets.get(sessions.get(msg.sessionId ?? '') ?? '');
	if (!target || state.options.failNavigate) {
		sendError(socket, msg.id, -32000, 'Navigation failed');
		return;
	}
	target.url = String(msg.params?.url ?? target.url);
	sendResult(socket, msg.id, { frameId: 'frame-1' });
}

function handlePageSocket(socket: WebSocket, target: StubTarget, options: StubCdpOptions) {
	socket.on('message', (raw) => {
		const msg = JSON.parse(String(raw)) as CdpRequest;
		if (msg.method === 'Page.navigate') {
			if (options.failNavigate) {
				sendError(socket, msg.id, -32000, 'Navigation failed');
				return;
			}
			target.url = String(msg.params?.url ?? target.url);
			sendResult(socket, msg.id, { frameId: 'frame-1' });
			return;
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
