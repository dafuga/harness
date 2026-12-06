import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { bridgeScreen } from '../../src/services/execution-runtimes/container-viewer-gate-service/bridgeScreen';

vi.mock('node:timers', () => ({
	setInterval: (...args: Parameters<typeof globalThis.setInterval>) =>
		globalThis.setInterval(...args),
	clearInterval: (handle: ReturnType<typeof globalThis.setInterval>) =>
		globalThis.clearInterval(handle)
}));

const maxBuffered = 8 * 1024 * 1024;

function makeFakes() {
	const socket = Object.assign(new EventEmitter(), {
		send: vi.fn(),
		close: vi.fn(),
		terminate: vi.fn(),
		bufferedAmount: 0
	});
	const screen = Object.assign(new EventEmitter(), {
		write: vi.fn(),
		destroy: vi.fn(),
		pause: vi.fn(),
		resume: vi.fn()
	});
	return { socket, screen };
}

function record(state: string, cases: Parameters<typeof recordExampleCases>[1]) {
	recordExampleCases(
		{
			unitId: 'service.execution-runtimes-container-viewer-gate-service-bridge-screen',
			symbol: 'bridgeScreen',
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		cases
	);
}

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
});

test('Bytes are copied in both directions', () => {
	const { socket, screen } = makeFakes();
	bridgeScreen(socket as never, screen as never);
	const fromScreen = Buffer.from('a');
	const fromViewer = Buffer.from('b');
	screen.emit('data', fromScreen);
	socket.emit('message', fromViewer);
	expect(socket.send).toHaveBeenCalledWith(fromScreen, { binary: true });
	expect(screen.pause).not.toHaveBeenCalled();
	expect(screen.write).toHaveBeenCalledWith(fromViewer);
	record('copies-both-ways', [
		{
			name: 'screen bytes are sent to the viewer as binary',
			input: { direction: 'screen-to-viewer', bytes: 'a' },
			output: { sentBinary: true, paused: false }
		},
		{
			name: 'viewer bytes are written to the screen',
			input: { direction: 'viewer-to-screen', bytes: 'b' },
			output: { written: true }
		}
	]);
});

test('Revoked admission stops screen bytes and tears both ends down', () => {
	const { socket, screen } = makeFakes();
	bridgeScreen(socket as never, screen as never, () => false);
	screen.emit('data', Buffer.from('a'));
	expect(socket.send).not.toHaveBeenCalled();
	expect(screen.destroy).toHaveBeenCalledTimes(1);
	expect(socket.terminate).toHaveBeenCalledTimes(1);
	record('revoked-screen-data', [
		{
			name: 'screen bytes after revocation are dropped and both ends close',
			input: { admitted: false, event: 'data' },
			output: { sent: false, screenDestroyed: 1, socketTerminated: 1 }
		}
	]);
});

test('Revoked admission stops viewer input', () => {
	const { socket, screen } = makeFakes();
	bridgeScreen(socket as never, screen as never, () => false);
	socket.emit('message', Buffer.from('b'));
	expect(screen.write).not.toHaveBeenCalled();
	expect(screen.destroy).toHaveBeenCalledTimes(1);
	expect(socket.terminate).toHaveBeenCalledTimes(1);
	record('revoked-viewer-input', [
		{
			name: 'viewer input after revocation is never written to the screen',
			input: { admitted: false, event: 'message' },
			output: { written: false, screenDestroyed: 1, socketTerminated: 1 }
		}
	]);
});

test('A slow viewer pauses the screen until the buffer drains', () => {
	const { socket, screen } = makeFakes();
	bridgeScreen(socket as never, screen as never);
	socket.bufferedAmount = maxBuffered;
	screen.emit('data', Buffer.from('x'));
	expect(screen.pause).not.toHaveBeenCalled();
	socket.bufferedAmount = maxBuffered + 1;
	screen.emit('data', Buffer.from('y'));
	expect(screen.pause).toHaveBeenCalledTimes(1);
	vi.advanceTimersByTime(100);
	expect(screen.resume).not.toHaveBeenCalled();
	socket.bufferedAmount = maxBuffered;
	vi.advanceTimersByTime(100);
	expect(screen.resume).toHaveBeenCalledTimes(1);
	vi.advanceTimersByTime(1000);
	expect(screen.resume).toHaveBeenCalledTimes(1);
	expect(vi.getTimerCount()).toBe(0);
	record('backpressure-pause-resume', [
		{
			name: 'exactly the limit does not pause',
			input: { bufferedAmount: maxBuffered },
			output: { paused: false }
		},
		{
			name: 'one byte over the limit pauses once and resumes after drain',
			input: { bufferedAmount: maxBuffered + 1 },
			output: { paused: 1, resumedAfterDrain: 1, timersLeft: 0 }
		}
	]);
});

test('Closing while paused clears the resume timer and destroys the screen', () => {
	const { socket, screen } = makeFakes();
	bridgeScreen(socket as never, screen as never);
	socket.bufferedAmount = 9000000;
	screen.emit('data', Buffer.from('x'));
	socket.emit('close');
	expect(screen.destroy).toHaveBeenCalledTimes(1);
	expect(vi.getTimerCount()).toBe(0);
	socket.bufferedAmount = 0;
	vi.advanceTimersByTime(500);
	expect(screen.resume).not.toHaveBeenCalled();
	record('close-while-paused', [
		{
			name: 'closing a paused viewer clears the timer and destroys the screen',
			input: { bufferedAmount: 9000000, event: 'close' },
			output: { screenDestroyed: 1, timersLeft: 0, resumed: false }
		}
	]);
});

test('Screen end closes the viewer and errors terminate it', () => {
	const endCase = makeFakes();
	bridgeScreen(endCase.socket as never, endCase.screen as never);
	endCase.screen.emit('end');
	expect(endCase.socket.close).toHaveBeenCalledTimes(1);
	expect(endCase.socket.terminate).not.toHaveBeenCalled();

	const screenError = makeFakes();
	bridgeScreen(screenError.socket as never, screenError.screen as never);
	screenError.screen.emit('error', new Error('x'));
	expect(screenError.socket.terminate).toHaveBeenCalledTimes(1);

	const viewerError = makeFakes();
	bridgeScreen(viewerError.socket as never, viewerError.screen as never);
	viewerError.socket.emit('error', new Error('y'));
	expect(viewerError.socket.terminate).toHaveBeenCalledTimes(1);

	const viewerClose = makeFakes();
	bridgeScreen(viewerClose.socket as never, viewerClose.screen as never);
	viewerClose.socket.emit('close');
	expect(viewerClose.screen.destroy).toHaveBeenCalledTimes(1);
	record('end-and-errors', [
		{
			name: 'screen end closes the viewer gracefully',
			input: { event: 'screen end' },
			output: { socketClosed: 1, socketTerminated: 0 }
		},
		{
			name: 'screen error terminates the viewer',
			input: { event: 'screen error' },
			output: { socketTerminated: 1 }
		},
		{
			name: 'viewer error terminates the viewer',
			input: { event: 'viewer error' },
			output: { socketTerminated: 1 }
		},
		{
			name: 'viewer close destroys the screen',
			input: { event: 'viewer close' },
			output: { screenDestroyed: 1 }
		}
	]);
});
