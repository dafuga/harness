import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Mock } from 'vitest';
import { recordExampleCases } from '../support/recordExampleCases';
import { openSlackSocket } from '../../src/adapters/agents-providers/slack-adapter/openSlackSocket';

const h = vi.hoisted(() => ({
	sockets: [] as Array<{ args: unknown[]; on: Mock; terminate: Mock }>,
	stream: { write: vi.fn(), destroy: vi.fn() },
	createStream: vi.fn()
}));

vi.mock('ws', () => ({
	WebSocket: class {
		terminate = vi.fn();
		on = vi.fn();
		args: unknown[];
		constructor(...args: unknown[]) {
			this.args = args;
			h.sockets.push(this);
		}
	},
	createWebSocketStream: h.createStream
}));

const url = new URL('wss://example.test/link');
const socketOptions = { followRedirects: false, handshakeTimeout: 10000, maxPayload: 262144 };

beforeEach(() => {
	h.sockets.length = 0;
	h.stream.write.mockReset();
	h.stream.destroy.mockReset();
	h.createStream.mockReset();
	h.createStream.mockReturnValue(h.stream);
});

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

test('connect-options opens without redirects and with bounded frames', () => {
	vi.useFakeTimers();
	const c = openSlackSocket(url, new AbortController().signal);
	const [socket] = h.sockets;
	expect(socket.args).toEqual([url, socketOptions]);
	expect(socket.args[0]).toBe(url);
	expect(h.createStream).toHaveBeenCalledWith(socket, {
		readableObjectMode: true,
		highWaterMark: 64
	});
	expect(c.frames).toBe(h.stream);
	expect(socket.on).toHaveBeenCalledWith('ping', expect.any(Function));
	expect(socket.on).toHaveBeenCalledWith('message', expect.any(Function));
	recordExampleCases(
		{
			unitId: 'adapter.agents-providers-slack-adapter-open-slack-socket',
			symbol: 'openSlackSocket',
			state: 'connect-options',
			evidence: 'examples-cases',
			file: 'connect-options.json'
		},
		[
			{
				name: 'socket opens with redirects disabled and bounded frames',
				input: { url: url.href },
				output: {
					followRedirects: false,
					handshakeTimeout: 10000,
					maxPayload: 262144,
					streamHighWaterMark: 64,
					framesIsStream: true,
					listensFor: ['ping', 'message']
				}
			}
		]
	);
	c.close();
});

test('ack-writes-envelope writes the envelope id and settles with the write callback', async () => {
	h.stream.write.mockImplementation((_data: string, cb: (error?: Error) => void) => cb());
	const c = openSlackSocket(url, new AbortController().signal);
	await expect(c.ack('env-1')).resolves.toBeUndefined();
	expect(h.stream.write).toHaveBeenCalledWith('{"envelope_id":"env-1"}', expect.any(Function));
	h.stream.write.mockImplementation((_data: string, cb: (error?: Error) => void) =>
		cb(new Error('closed'))
	);
	await expect(c.ack('env-2')).rejects.toThrow('closed');
	recordExampleCases(
		{
			unitId: 'adapter.agents-providers-slack-adapter-open-slack-socket',
			symbol: 'openSlackSocket',
			state: 'ack-writes-envelope',
			evidence: 'examples-cases',
			file: 'ack-writes-envelope.json'
		},
		[
			{
				name: 'successful write resolves with the envelope frame',
				input: 'env-1',
				output: { written: '{"envelope_id":"env-1"}' }
			},
			{ name: 'write failure rejects the acknowledgment', input: 'env-2', error: 'closed' }
		]
	);
});

test('idle-timeout-refreshed terminates after silence and refreshes on activity', () => {
	const timer = { refresh: vi.fn() };
	const spy = vi.spyOn(globalThis, 'setTimeout').mockReturnValue(timer as never);
	const c = openSlackSocket(url, new AbortController().signal);
	const [socket] = h.sockets;
	expect(spy).toHaveBeenCalledWith(expect.any(Function), 90000);
	const handlers = socket.on.mock.calls.map(([event, handler]) => [event, handler]);
	for (const [event, handler] of handlers) {
		if (event === 'ping' || event === 'message') (handler as () => void)();
	}
	expect(timer.refresh).toHaveBeenCalledTimes(2);
	const [timeoutFn] = spy.mock.calls[0] as [() => void, number];
	timeoutFn();
	expect(socket.terminate).toHaveBeenCalledTimes(1);
	recordExampleCases(
		{
			unitId: 'adapter.agents-providers-slack-adapter-open-slack-socket',
			symbol: 'openSlackSocket',
			state: 'idle-timeout-refreshed',
			evidence: 'examples-cases',
			file: 'idle-timeout-refreshed.json'
		},
		[
			{
				name: 'idle timer is scheduled for 90 seconds',
				input: { timeoutMs: 90000 },
				output: { scheduledMs: 90000 }
			},
			{
				name: 'ping and message activity refresh the timer',
				input: { events: ['ping', 'message'] },
				output: { refreshCalls: 2 }
			},
			{
				name: 'silence past the timeout terminates the socket',
				input: { silentForMs: 90000 },
				output: { terminateCalls: 1 }
			}
		]
	);
	c.close();
});

test('abort-terminates closes the socket on abort, including an already aborted signal', () => {
	vi.useFakeTimers();
	const controller = new AbortController();
	openSlackSocket(url, controller.signal);
	const [socket] = h.sockets;
	expect(socket.terminate).not.toHaveBeenCalled();
	controller.abort();
	expect(socket.terminate).toHaveBeenCalledTimes(1);
	openSlackSocket(url, AbortSignal.abort());
	const aborted = h.sockets[1];
	expect(aborted.terminate).toHaveBeenCalledTimes(1);
	recordExampleCases(
		{
			unitId: 'adapter.agents-providers-slack-adapter-open-slack-socket',
			symbol: 'openSlackSocket',
			state: 'abort-terminates',
			evidence: 'examples-cases',
			file: 'abort-terminates.json'
		},
		[
			{
				name: 'abort after open terminates the socket once',
				input: { signal: 'aborted after open' },
				output: { terminateBeforeAbort: 0, terminateAfterAbort: 1 }
			},
			{
				name: 'already aborted signal terminates during open',
				input: { signal: 'aborted before open' },
				output: { terminateCalls: 1 }
			}
		]
	);
});

test('close-cleans-up destroys the stream, clears the idle timer and detaches the abort listener', () => {
	vi.useFakeTimers();
	const controller = new AbortController();
	const c = openSlackSocket(url, controller.signal);
	const [socket] = h.sockets;
	c.close();
	expect(h.stream.destroy).toHaveBeenCalledTimes(1);
	controller.abort();
	vi.advanceTimersByTime(90000);
	expect(socket.terminate).not.toHaveBeenCalled();
	recordExampleCases(
		{
			unitId: 'adapter.agents-providers-slack-adapter-open-slack-socket',
			symbol: 'openSlackSocket',
			state: 'close-cleans-up',
			evidence: 'examples-cases',
			file: 'close-cleans-up.json'
		},
		[
			{
				name: 'close destroys the frame stream once',
				input: { action: 'close' },
				output: { destroyCalls: 1 }
			},
			{
				name: 'later abort and idle time do not terminate a closed socket',
				input: { action: 'abort then advance 90000ms' },
				output: { terminateCalls: 0 }
			}
		]
	);
});
