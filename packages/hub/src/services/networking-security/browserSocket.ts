import { RemoteFailure, remoteLimits, type RemoteSocket } from '../../../../remote/src/index';

/** The page's own socket to the Hub. The Hub cookie goes with it and is never read here. */
export function browserSocket(path: string): RemoteSocket {
	const url = new URL(path, location.href);
	url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
	const socket = new WebSocket(url);
	const opened = new Promise<void>((resolve, reject) => {
		socket.addEventListener('open', () => resolve(), { once: true });
		const fail = () =>
			reject(new RemoteFailure('failed', 'Could not open the computer connection.'));
		socket.addEventListener('error', fail, { once: true });
		socket.addEventListener('close', fail, { once: true });
	});
	const ping = setInterval(() => {
		if (socket.readyState === WebSocket.OPEN) socket.send('ping');
	}, remoteLimits.pingMs);
	socket.addEventListener('close', () => clearInterval(ping), { once: true });
	return {
		opened,
		send: (text) => socket.send(text),
		close: (code) => socket.close(code),
		onMessage: (listener) =>
			socket.addEventListener('message', (event) => {
				if (typeof event.data === 'string') listener(event.data);
			}),
		onClose: (listener) => socket.addEventListener('close', (event) => listener(event.code))
	};
}
