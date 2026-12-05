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
const unitId = 'service.execution-runtimes-container-viewer-gate-service-bridge-screen';

function fresh(admitted?: () => boolean) {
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
	bridgeScreen(socket as never, screen as never, admitted);
	return { socket, screen };
}

type Bridge = ReturnType<typeof fresh>;

/** Snapshot of every observable effect, so each recorded case shows what happened at that step. */
function observe({ socket, screen }: Bridge) {
	const n = (mock: { mock: { calls: unknown[] } }) => mock.mock.calls.length;
	return {
		sent: n(socket.send),
		written: n(screen.write),
		paused: n(screen.pause),
		resumed: n(screen.resume),
		screenDestroyed: n(screen.destroy),
		socketClosed: n(socket.close),
		socketTerminated: n(socket.terminate),
		timers: vi.getTimerCount()
	};
}

function step(name: string, input: unknown, bridge: Bridge) {
	return { name, input, output: observe(bridge) };
}

function record(state: string, cases: Array<ReturnType<typeof step>>) {
	return recordExampleCases(
		{ unitId, evidence: 'examples-cases', symbol: 'bridgeScreen', state, file: `${state}.json` },
		cases
	);
}

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
});

test('bridgeScreen copies bytes both ways', () => {
	const bridge = fresh();
	const { socket, screen } = bridge;
	screen.emit('data', Buffer.from('a'));
	expect(socket.send).toHaveBeenCalledWith(Buffer.from('a'), { binary: true });
	expect(screen.pause).not.toHaveBeenCalled();
	const afterScreen = step('screen bytes reach the viewer as binary', 'a', bridge);

	socket.emit('message', Buffer.from('b'));
	expect(screen.write).toHaveBeenCalledWith(Buffer.from('b'));
	record('copies-both-ways', [afterScreen, step('viewer bytes reach the screen', 'b', bridge)]);
});

test('bridgeScreen revoked admission stops screen bytes and tears both ends down', () => {
	const bridge = fresh(() => false);
	bridge.screen.emit('data', Buffer.from('a'));
	expect(bridge.socket.send).not.toHaveBeenCalled();
	expect(bridge.screen.destroy).toHaveBeenCalledTimes(1);
	expect(bridge.socket.terminate).toHaveBeenCalledTimes(1);
	record('revoked-screen-data', [
		step('revoked screen data is dropped and torn down', 'a', bridge)
	]);
});

test('bridgeScreen revoked admission stops viewer input', () => {
	const bridge = fresh(() => false);
	bridge.socket.emit('message', Buffer.from('b'));
	expect(bridge.screen.write).not.toHaveBeenCalled();
	expect(bridge.screen.destroy).toHaveBeenCalledTimes(1);
	expect(bridge.socket.terminate).toHaveBeenCalledTimes(1);
	record('revoked-viewer-input', [step('revoked viewer input is not written', 'b', bridge)]);
});

test('bridgeScreen pauses a slow viewer until the buffer drains', () => {
	const bridge = fresh();
	const { socket, screen } = bridge;
	const steps: Array<ReturnType<typeof step>> = [];

	socket.bufferedAmount = maxBuffered;
	screen.emit('data', Buffer.from('a'));
	expect(screen.pause).not.toHaveBeenCalled();
	steps.push(step('buffer at the limit does not pause', maxBuffered, bridge));

	socket.bufferedAmount = maxBuffered + 1;
	screen.emit('data', Buffer.from('b'));
	expect(screen.pause).toHaveBeenCalledTimes(1);
	steps.push(step('buffer above the limit pauses', maxBuffered + 1, bridge));

	vi.advanceTimersByTime(100);
	expect(screen.resume).not.toHaveBeenCalled();
	steps.push(step('full buffer keeps the screen paused', 100, bridge));

	socket.bufferedAmount = maxBuffered;
	vi.advanceTimersByTime(100);
	expect(screen.resume).toHaveBeenCalledTimes(1);
	steps.push(step('drained buffer resumes once', maxBuffered, bridge));

	vi.advanceTimersByTime(1000);
	expect(screen.resume).toHaveBeenCalledTimes(1);
	expect(vi.getTimerCount()).toBe(0);
	steps.push(step('resume timer is cleared after draining', 1000, bridge));
	record('backpressure-pause-resume', steps);
});

test('bridgeScreen closing while paused clears the resume timer', () => {
	const bridge = fresh();
	const { socket, screen } = bridge;
	socket.bufferedAmount = 9000000;
	screen.emit('data', Buffer.from('a'));
	expect(screen.pause).toHaveBeenCalledTimes(1);
	const paused = step('oversized buffer pauses the screen', 9000000, bridge);

	socket.emit('close');
	expect(screen.destroy).toHaveBeenCalledTimes(1);
	expect(vi.getTimerCount()).toBe(0);
	const closed = step('viewer close destroys the screen', 'close', bridge);

	socket.bufferedAmount = 0;
	vi.advanceTimersByTime(500);
	expect(screen.resume).not.toHaveBeenCalled();
	record('close-while-paused', [paused, closed, step('drained buffer never resumes', 500, bridge)]);
});

test('bridgeScreen closes the viewer on screen end and terminates on errors', () => {
	const endBridge = fresh();
	endBridge.screen.emit('end');
	expect(endBridge.socket.close).toHaveBeenCalledTimes(1);
	expect(endBridge.socket.terminate).not.toHaveBeenCalled();

	const screenError = fresh();
	screenError.screen.emit('error', new Error('x'));
	expect(screenError.socket.terminate).toHaveBeenCalledTimes(1);

	const viewerError = fresh();
	viewerError.socket.emit('error', new Error('y'));
	expect(viewerError.socket.terminate).toHaveBeenCalledTimes(1);

	const viewerClose = fresh();
	viewerClose.socket.emit('close');
	expect(viewerClose.screen.destroy).toHaveBeenCalledTimes(1);

	record('end-and-errors', [
		step('screen end closes the viewer', 'end', endBridge),
		step('screen error terminates the viewer', 'screen error', screenError),
		step('viewer error terminates the viewer', 'viewer error', viewerError),
		step('viewer close destroys the screen', 'viewer close', viewerClose)
	]);
});
