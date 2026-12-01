import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { expect, vi } from 'vitest';
import type { WebSocket } from 'ws';
import { bridgeScreen } from '../../../src/services/execution-runtimes/container-viewer-gate-service/bridgeScreen';

export async function proveScreenBackpressure() {
	const socket = Object.assign(new EventEmitter(), { bufferedAmount: 0, send: vi.fn() });
	const screen = new PassThrough();
	bridgeScreen(socket as unknown as WebSocket, screen);
	try {
		for (let cycle = 0; cycle < 2; cycle++) {
			socket.bufferedAmount = 9 * 1024 * 1024;
			const sent = socket.send.mock.calls.length;
			screen.write(Buffer.from('frame'));
			await expect.poll(() => socket.send.mock.calls.length).toBe(sent + 1);
			expect(screen.isPaused()).toBe(true);
			socket.bufferedAmount = 0;
			await expect.poll(() => screen.isPaused()).toBe(false);
		}
		expect(socket.listenerCount('close')).toBe(1);
	} finally {
		socket.emit('close');
	}
}
