// @harness-uid u_2ojawq54hj
import { CanaryBrowserError } from './CanaryBrowserError';
import type { CdpReply } from './canary.types';

const replyMs = 30_000;
const defaultHiddenTimeoutMs = 5_000;

/** Send commands over one DevTools WebSocket, optionally scoped to a flattened target session. */
export async function cdpConnection(address: string) {
	const socket = new WebSocket(address);
	await new Promise<void>((resolve, reject) => {
		socket.addEventListener('open', () => resolve(), { once: true });
		const fail = () => reject(new CanaryBrowserError('the DevTools socket did not open'));
		socket.addEventListener('error', fail, { once: true });
	});
	let last = 0;
	function send(
		method: string,
		params: object = {},
		sessionId?: string
	): Promise<Record<string, unknown>> {
		const id = ++last;
		return new Promise((resolve, reject) => {
			const timer = setTimeout(
				() => reject(new CanaryBrowserError(`${method} timed out`)),
				replyMs
			);
			const listen = (event: MessageEvent) => {
				const reply = JSON.parse(String(event.data)) as CdpReply;
				if (reply.id !== id) return;
				clearTimeout(timer);
				socket.removeEventListener('message', listen);
				if (reply.error) reject(new CanaryBrowserError(`${method}: ${reply.error.message}`));
				else resolve(reply.result ?? {});
			};
			socket.addEventListener('message', listen);
			const payload = sessionId ? { id, method, params, sessionId } : { id, method, params };
			socket.send(JSON.stringify(payload));
		});
	}
	return { send, close: () => socket.close() };
}

/** The id a command must answer with. */
function replyId(reply: Record<string, unknown>, name: string, method: string): string {
	const id = reply[name];
	if (typeof id === 'string' && id) return id;
	throw new CanaryBrowserError(`${method} returned no ${name}`);
}

/**
 * Open a windowless, tabless CDP target in an existing browser via `Target.createTarget`
 * with `hidden: true` so background jobs never pop up a visible window.
 */
export async function openHiddenTarget(
	browser: string,
	timeoutMs: number = defaultHiddenTimeoutMs
) {
	const reply = await fetch(`${browser}/json/version`, {
		signal: AbortSignal.timeout(timeoutMs)
	});
	if (!reply.ok) {
		throw new CanaryBrowserError(`the browser refused /json/version (${reply.status})`);
	}
	const info = (await reply.json()) as { webSocketDebuggerUrl?: string };
	if (!info.webSocketDebuggerUrl) {
		throw new CanaryBrowserError('the browser reported no DevTools browser socket');
	}
	const connection = await cdpConnection(info.webSocketDebuggerUrl);
	let targetId: string | undefined;
	try {
		const created = await connection.send('Target.createTarget', {
			url: 'about:blank',
			hidden: true
		});
		targetId = replyId(created, 'targetId', 'Target.createTarget');
		const attached = await connection.send('Target.attachToTarget', { targetId, flatten: true });
		const sessionId = replyId(attached, 'sessionId', 'Target.attachToTarget');
		await connection
			.send(
				'Emulation.setDeviceMetricsOverride',
				{ width: 1280, height: 900, deviceScaleFactor: 1, mobile: false },
				sessionId
			)
			.catch(() => {});
		return {
			send: (method: string, params: object = {}) => connection.send(method, params, sessionId),
			async close() {
				try {
					await connection.send('Target.closeTarget', { targetId }).catch(() => {});
				} finally {
					connection.close();
				}
			}
		};
	} catch (error) {
		if (targetId) await connection.send('Target.closeTarget', { targetId }).catch(() => {});
		connection.close();
		throw error;
	}
}
