// @harness-uid u_la3sco43bv
import type { Duplex } from 'node:stream';
import { clearInterval, setInterval } from 'node:timers';
import type { WebSocket } from 'ws';
import { bridgeScreen } from '../container-viewer-gate-service/bridgeScreen';

/** Stop screen bytes in both directions and wait for both connections to close. */
export function privateScreen(socket: WebSocket, screen: Duplex, admitted: () => boolean) {
	const wsClosed = new Promise<void>((done) => socket.once('close', done));
	const pipeClosed = new Promise<void>((done) => screen.once('close', done));
	screen.once('close', () => socket.terminate());
	const closed = Promise.all([wsClosed, pipeClosed]).then(() => undefined);
	const stop = () => {
		screen.destroy();
		socket.terminate();
		return closed;
	};
	const timer = setInterval(() => {
		if (!admitted()) void stop();
	}, 250);
	void closed.then(() => clearInterval(timer));
	bridgeScreen(socket, screen, admitted);
	return { closed, stop };
}
