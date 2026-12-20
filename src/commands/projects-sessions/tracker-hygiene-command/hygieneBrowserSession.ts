import { existsSync } from 'node:fs';
import { basename, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { z } from 'zod';
import { ProcessIdentityAdapter } from '../../../services/agents-providers/agent-activity-service/ProcessIdentityAdapter';
import { HygieneError } from './HygieneError';
import { isClosing, markResource, saveResource } from './hygieneLedger';

const browserPath = /^\/devtools\/browser\/([a-f0-9-]{36})$/i;
export const hygieneTargetId = z.string().regex(/^[a-f0-9]{32}$/i);

export const browserHolderPayload = z.object({
	kind: z.enum(['tab', 'window']),
	address: z.string(),
	origin: z.string(),
	browser: z.string().uuid()
});

export function parseBrowserAddress(address: string): URL {
	const url = new URL(address);
	if (
		(!['http:', 'https:'].includes(url.protocol) && url.href !== 'about:blank') ||
		url.username ||
		url.password
	)
		throw new HygieneError('Use an HTTP(S) URL or about:blank in automation Chrome.');
	return url;
}

export async function browserIdentity(origin: string): Promise<string> {
	if (!/^http:\/\/127\.0\.0\.1:[0-9]+$/.test(origin))
		throw new HygieneError('Chrome debugging requires a loopback endpoint.');
	const response = await fetch(origin + '/json/version', {
		redirect: 'error',
		signal: AbortSignal.timeout(2500)
	});
	if (!response.ok) throw new HygieneError('Automation Chrome is unavailable.');
	const version = z.object({ webSocketDebuggerUrl: z.string() }).parse(await response.json());
	const url = new URL(version.webSocketDebuggerUrl);
	const id = browserPath.exec(url.pathname)?.[1];
	if (!id || url.origin !== origin.replace('http:', 'ws:'))
		throw new HygieneError('Unexpected automation Chrome identity.');
	return z.string().uuid().parse(id);
}

export async function browserMessage(
	{ browser, origin }: { browser: string; origin: string },
	method: string,
	params = {},
	target?: string
) {
	const endpoint =
		origin.replace('http:', 'ws:') +
		'/devtools/' +
		(target ? 'page/' + target : 'browser/' + browser);
	const socket = await connectSocket(endpoint);
	try {
		return await sendSocketCommand(socket, 1, { method, params });
	} finally {
		socket.close();
	}
}

async function connectSocket(endpoint: string): Promise<WebSocket> {
	const socket = new WebSocket(endpoint);
	await new Promise<void>((resolve, reject) => {
		const refuse = () => reject(new HygieneError('Automation Chrome did not open a session.'));
		const timeout = setTimeout(refuse, 4000);
		const done = (fn: () => void) => () => {
			clearTimeout(timeout);
			fn();
		};
		socket.addEventListener('open', done(resolve), { once: true });
		socket.addEventListener('error', done(refuse), { once: true });
	});
	return socket;
}

async function openBrowserSocket(origin: string, browser: string) {
	const socket = await connectSocket(
		origin.replace('http:', 'ws:') + '/devtools/browser/' + browser
	);
	let closed = false;
	let last = 0;
	socket.addEventListener('close', () => (closed = true));
	const send = (method: string, params: object = {}, sessionId?: string) =>
		sendSocketCommand(socket, ++last, { method, params, sessionId });
	return { send, close: () => socket.close(), isClosed: () => closed };
}

function sendSocketCommand(
	socket: WebSocket,
	id: number,
	command: { method: string; params: object; sessionId?: string }
) {
	return new Promise<Record<string, unknown>>((resolve, reject) => {
		const refuse = () =>
			reject(new HygieneError('Automation Chrome did not complete ' + command.method + '.'));
		const timeout = setTimeout(refuse, 4000);
		const cleanup = () => {
			clearTimeout(timeout);
			socket.removeEventListener('message', onMessage);
			socket.removeEventListener('close', onClose);
			socket.removeEventListener('error', onClose);
		};
		const onClose = () => {
			cleanup();
			refuse();
		};
		const onMessage = (event: MessageEvent) => {
			const data = JSON.parse(String(event.data));
			if (data.id !== id) return;
			cleanup();
			if (data.error) refuse();
			else resolve(data.result ?? {});
		};
		socket.addEventListener('message', onMessage);
		socket.addEventListener('close', onClose);
		socket.addEventListener('error', onClose);
		const payload = command.sessionId
			? { id, method: command.method, params: command.params, sessionId: command.sessionId }
			: { id, method: command.method, params: command.params };
		socket.send(JSON.stringify(payload));
	});
}

/** Keeps the hidden CDP browser session attached until cleanup or signal. */
export async function holdHygieneBrowser(
	entry: string,
	payload: z.infer<typeof browserHolderPayload>
) {
	const signal = watchStopSignals();
	const url = parseBrowserAddress(payload.address);
	const pid = process.pid;
	const start = new ProcessIdentityAdapter().find(pid).startedAt;
	if (!start) throw new HygieneError('Could not identify the browser holder process.');
	let session: Awaited<ReturnType<typeof openBrowserSocket>> | undefined;
	let target: string | undefined;
	let ready = false;
	try {
		if (payload.browser !== (await browserIdentity(payload.origin)))
			throw new HygieneError('Automation Chrome identity changed.');
		saveResource(entry, { kind: payload.kind, browser: payload.browser, pid, start });
		session = await openBrowserSocket(payload.origin, payload.browser);
		const blank = 'about:blank#harness-' + basename(entry);
		const created = await session.send('Target.createTarget', { url: blank, hidden: true });
		target = hygieneTargetId.parse(created.targetId);
		saveResource(entry, { kind: payload.kind, browser: payload.browser, target, pid, start });
		if (url.href !== 'about:blank') await navigateSessionTarget(session, target, url.href);
		if (signal.isStopping() || isClosing(entry))
			throw new HygieneError('The Tracker run is closing.');
		markResource(entry, 'ready');
		ready = true;
		await waitUntilBrowserRelease(entry, session, signal.isStopping);
	} finally {
		await releaseBrowserSession(entry, { session, target, ready });
	}
}

function watchStopSignals() {
	let stopping = false;
	const stop = () => {
		stopping = true;
	};
	process.on('SIGTERM', stop);
	process.on('SIGINT', stop);
	return { isStopping: () => stopping };
}

async function waitUntilBrowserRelease(
	entry: string,
	session: Awaited<ReturnType<typeof openBrowserSocket>>,
	isStopping: () => boolean
) {
	while (isEntryActive(entry) && !isStopping() && !session.isClosed()) {
		await delay(100);
	}
}

function isEntryActive(entry: string) {
	return existsSync(entry) && !isClosing(entry) && !existsSync(join(entry, 'closed'));
}

async function releaseBrowserSession(
	entry: string,
	state: {
		session?: Awaited<ReturnType<typeof openBrowserSocket>>;
		target?: string;
		ready: boolean;
	}
) {
	if (state.target && state.session && !state.session.isClosed()) {
		await state.session
			.send('Target.closeTarget', { targetId: state.target })
			.catch(() => undefined);
	}
	state.session?.close();
	if (!state.ready && existsSync(entry)) markResource(entry, 'closed');
}

async function navigateSessionTarget(
	session: Awaited<ReturnType<typeof openBrowserSocket>>,
	targetId: string,
	url: string
) {
	const attached = await session.send('Target.attachToTarget', { targetId, flatten: true });
	const sessionId = z.string().min(1).parse(attached.sessionId);
	try {
		await session.send('Page.navigate', { url }, sessionId);
	} finally {
		await session.send('Target.detachFromTarget', { sessionId }).catch(() => undefined);
	}
}
