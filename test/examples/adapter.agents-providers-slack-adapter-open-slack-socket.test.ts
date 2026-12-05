import { afterEach, beforeEach, test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { openSlackSocket } from '../../src/adapters/agents-providers/slack-adapter/openSlackSocket';

type FakeSocket = {
	args: unknown[];
	terminate: ReturnType<typeof vi.fn>;
	on: ReturnType<typeof vi.fn>;
};

const h = vi.hoisted(() => ({
	sockets: [] as FakeSocket[],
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

function open(controller = new AbortController()) {
	h.createStream.mockReturnValue(h.stream);
	const connection = openSlackSocket(url, controller.signal);
	const socket = h.sockets[h.sockets.length - 1];
	return { connection, controller, socket };
}

beforeEach(() => {
	h.sockets.length = 0;
	h.stream.write.mockReset();
	h.stream.destroy.mockReset();
	h.createStream.mockReset();
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

test('connect options keep the socket bounded and non-redirecting', () => {
	const { connection } = open();
	const socket = h.sockets[0];
	expect(socket.args).toEqual([
		url,
		{ followRedirects: false, handshakeTimeout: 10000, maxPayload: 262144 }
	]);
	expect(h.createStream).toHaveBeenCalledWith(socket, {
		readableObjectMode: true,
		highWaterMark: 64
	});
	expect(connection.frames).toBe(h.stream);
	expect(socket.on).toHaveBeenCalledWith('ping', expect.any(Function));
	expect(socket.on).toHaveBeenCalledWith('message', expect.any(Function));
	connection.close();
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
				name: 'socket opens without redirects and bounded frames',
				input: url.href,
				output: socket.args[1]
			}
		]
	);
});

test('ack writes the envelope id and settles with the write callback', async () => {
	const { connection } = open();
	h.stream.write.mockImplementation((_data: string, callback: (error?: Error) => void) =>
		callback()
	);
	await expect(connection.ack('env-1')).resolves.toBeUndefined();
	expect(h.stream.write).toHaveBeenCalledWith('{"envelope_id":"env-1"}', expect.any(Function));
	h.stream.write.mockImplementation((_data: string, callback: (error?: Error) => void) =>
		callback(new Error('closed'))
	);
	await expect(connection.ack('env-2')).rejects.toThrow('closed');
	connection.close();
	recordExampleCases(
		{
			unitId: 'adapter.agents-providers-slack-adapter-open-slack-socket',
			symbol: 'openSlackSocket',
			state: 'ack-writes-envelope',
			evidence: 'examples-cases',
			file: 'ack-writes-envelope.json'
		},
		[{ name: 'ack resolves after a successful write', input: 'env-1', output: null }]
	);
});

test('ninety seconds of silence terminates and activity refreshes the timer', () => {
	const timer = { refresh: vi.fn() };
	const spy = vi.spyOn(globalThis, 'setTimeout').mockReturnValue(timer as never);
	const { connection, socket } = open();
	const idleCall = spy.mock.calls.find(([, ms]) => ms === 90000);
	expect(idleCall).toBeDefined();
	const handlerFor = (name: string) =>
		socket.on.mock.calls.find(([event]) => event === name)?.[1] as () => void;
	handlerFor('ping')();
	handlerFor('message')();
	expect(timer.refresh).toHaveBeenCalledTimes(2);
	(idleCall?.[0] as () => void)();
	expect(socket.terminate).toHaveBeenCalledTimes(1);
	connection.close();
	recordExampleCases(
		{
			unitId: 'adapter.agents-providers-slack-adapter-open-slack-socket',
			symbol: 'openSlackSocket',
			state: 'idle-timeout-refreshed',
			evidence: 'examples-cases',
			file: 'idle-timeout-refreshed.json'
		},
		[{ name: 'ping and message refresh the idle timer', input: 90000, output: null }]
	);
});

test('aborting the signal terminates the socket, including an already aborted signal', () => {
	const { connection, controller, socket } = open();
	expect(socket.terminate).not.toHaveBeenCalled();
	controller.abort();
	expect(socket.terminate).toHaveBeenCalledTimes(1);
	connection.close();
	const aborted = AbortSignal.abort();
	h.createStream.mockReturnValue(h.stream);
	openSlackSocket(url, aborted);
	const pre = h.sockets[h.sockets.length - 1];
	expect(pre.terminate).toHaveBeenCalledTimes(1);
	recordExampleCases(
		{
			unitId: 'adapter.agents-providers-slack-adapter-open-slack-socket',
			symbol: 'openSlackSocket',
			state: 'abort-terminates',
			evidence: 'examples-cases',
			file: 'abort-terminates.json'
		},
		[{ name: 'abort terminates the open socket', input: 'abort', output: null }]
	);
});

test('close destroys the stream, clears the idle timer and detaches the abort listener', () => {
	const { connection, controller, socket } = open();
	connection.close();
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
		[{ name: 'close stops idle and abort termination', input: 'close', output: null }]
	);
});
