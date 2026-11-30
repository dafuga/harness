import { createHash } from 'node:crypto';
import { Duplex } from 'node:stream';
import { test, vi } from 'vitest';
import { pipeWebSocket } from '../../src/adapters/execution-runtimes/container-cdp-adapter/pipeWebSocket';
import { ExpectedCliError } from '../../src/core/development-tooling/errors';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';

const UNIT_ID = 'adapter.execution-runtimes-container-cdp-adapter-pipe-web-socket';
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

function makePipe() {
	const written: Buffer[] = [];
	const stream = new Duplex({
		read() {},
		write(chunk, _encoding, callback) {
			written.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
			callback();
		}
	});
	const handlers = { message: vi.fn(), close: vi.fn() };
	return { stream, written, handlers };
}

function acceptHeaderFor(request: Buffer): { key: string; accept: string } {
	const match = /Sec-WebSocket-Key: ([^\r\n]+)/u.exec(request.toString());
	const key = match?.[1] ?? '';
	const accept = createHash('sha1')
		.update(key + WS_GUID)
		.digest('base64');
	return { key, accept };
}

function handshakeChunk(accept: string): Buffer {
	return Buffer.from(
		`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`
	);
}

async function openSocket(path = '/devtools/page/A') {
	const pipe = makePipe();
	const pending = pipeWebSocket(pipe.stream, path, pipe.handlers);
	const { key, accept } = acceptHeaderFor(pipe.written[0]);
	pipe.stream.push(handshakeChunk(accept));
	const socket = await pending;
	return { ...pipe, key, accept, socket };
}

function recordState(
	state: string,
	cases: { name: string; input: unknown; output?: unknown; error?: string }[]
): void {
	recordExampleCases(
		{
			unitId: UNIT_ID,
			symbol: 'pipeWebSocket',
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		cases
	);
}

test('Writes a WebSocket upgrade request for the path', () => {
	const { stream, written, handlers } = makePipe();
	void pipeWebSocket(stream, '/devtools/page/A', handlers);
	const request = written[0].toString();
	const prefix =
		'GET /devtools/page/A HTTP/1.1\r\nHost: 127.0.0.1:9222\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ';
	const suffix = '\r\nSec-WebSocket-Version: 13\r\n\r\n';
	expect(request.startsWith(prefix)).toBe(true);
	expect(request.endsWith(suffix)).toBe(true);
	const key = request.slice(prefix.length, request.length - suffix.length);
	expect(key).toMatch(/^[A-Za-z0-9+/]{22}==$/u);
	recordState('sends-upgrade-request-with-key', [
		{
			name: 'upgrade request includes path and base64 key',
			input: { path: '/devtools/page/A' },
			output: { hasValidKey: true, version: 13 }
		}
	]);
});

test('Resolves after a 101 with the right accept hash, and send writes a masked text frame', async () => {
	const { written, socket } = await openSocket();
	socket.send('hi');
	const frame = written[1];
	expect(frame[0]).toBe(0x81);
	expect(frame[1]).toBe(0x82);
	const mask = frame.subarray(2, 6);
	const unmasked = Buffer.from([frame[6] ^ mask[0], frame[7] ^ mask[1]]).toString();
	expect(unmasked).toBe('hi');
	recordState('resolves-socket-after-valid-handshake-and-send-masks-frames', [
		{
			name: 'valid 101 handshake resolves and send masks payload',
			input: { text: 'hi' },
			output: { opcode: frame[0], lengthByte: frame[1], unmasked }
		}
	]);
});

test('Server frames arriving with or after the handshake reach handlers.message', async () => {
	const { stream, written, handlers } = makePipe();
	const pending = pipeWebSocket(stream, '/devtools/page/A', handlers);
	const { accept } = acceptHeaderFor(written[0]);
	stream.push(Buffer.concat([handshakeChunk(accept), Buffer.from([0x81, 0x03, 0x61, 0x62, 0x63])]));
	await pending;
	expect(handlers.message).toHaveBeenCalledTimes(1);
	expect(handlers.message).toHaveBeenCalledWith('abc');
	stream.push(Buffer.from([0x81, 0x02, 0x6f, 0x6b]));
	expect(handlers.message).toHaveBeenLastCalledWith('ok');
	recordState('delivers-frames-that-follow-the-handshake-in-same-chunk', [
		{
			name: 'frames with and after handshake reach handlers.message',
			input: { frames: ['abc', 'ok'] },
			output: { messages: handlers.message.mock.calls.map(([msg]) => msg) }
		}
	]);
});

test('Rejects when the status is not 101 or the accept header does not match', async () => {
	const non101 = makePipe();
	const non101Pending = pipeWebSocket(non101.stream, '/devtools/page/A', non101.handlers);
	non101.stream.push('HTTP/1.1 200 OK\r\n\r\n');
	await expect(non101Pending).rejects.toThrow(ExpectedCliError);
	await expect(non101Pending).rejects.toThrow('DevTools refused the connection.');
	expect(non101.stream.destroyed).toBe(true);
	expect(non101.handlers.close).not.toHaveBeenCalled();

	const badAccept = makePipe();
	const badAcceptPending = pipeWebSocket(badAccept.stream, '/devtools/page/A', badAccept.handlers);
	badAccept.stream.push('HTTP/1.1 101 Switching Protocols\r\nSec-WebSocket-Accept: wrong\r\n\r\n');
	await expect(badAcceptPending).rejects.toThrow(ExpectedCliError);
	await expect(badAcceptPending).rejects.toThrow('DevTools refused the connection.');
	expect(badAccept.stream.destroyed).toBe(true);
	expect(badAccept.handlers.close).not.toHaveBeenCalled();

	recordState('rejects-on-wrong-accept-or-non-101', [
		{
			name: 'non-101 status rejected',
			input: { status: 200 },
			error: 'DevTools refused the connection.'
		},
		{
			name: 'mismatched accept rejected',
			input: { accept: 'wrong' },
			error: 'DevTools refused the connection.'
		}
	]);
});

test('Rejects when 16 KiB arrive without a header terminator', async () => {
	const { stream, handlers } = makePipe();
	const pending = pipeWebSocket(stream, '/devtools/page/A', handlers);
	stream.push(Buffer.alloc(16 * 1024 + 1, 0x61));
	await expect(pending).rejects.toThrow(ExpectedCliError);
	await expect(pending).rejects.toThrow('Bad DevTools reply.');
	expect(stream.destroyed).toBe(true);
	recordState('rejects-on-oversized-handshake', [
		{
			name: 'oversized handshake rejected',
			input: { bytes: 16 * 1024 + 1 },
			error: 'Bad DevTools reply.'
		}
	]);
});

test('A pipe that closes or errors before the handshake rejects', async () => {
	const closed = makePipe();
	const closedPending = pipeWebSocket(closed.stream, '/devtools/page/A', closed.handlers);
	closed.stream.emit('close');
	await expect(closedPending).rejects.toThrow('The browser pipe closed.');

	const errored = makePipe();
	const erroredPending = pipeWebSocket(errored.stream, '/devtools/page/A', errored.handlers);
	errored.stream.emit('error', new Error('x'));
	await expect(erroredPending).rejects.toThrow('The browser pipe failed.');

	recordState('stream-close-and-error-before-open-reject', [
		{
			name: 'close before handshake rejects',
			input: { event: 'close' },
			error: 'The browser pipe closed.'
		},
		{
			name: 'error before handshake rejects',
			input: { event: 'error' },
			error: 'The browser pipe failed.'
		}
	]);
});

test('After the socket is open, a closed pipe, error or close frame calls handlers.close instead of rejecting', async () => {
	const closed = await openSocket();
	closed.stream.emit('close');
	expect(closed.handlers.close).toHaveBeenCalledTimes(1);

	const framed = await openSocket();
	framed.stream.push(Buffer.from([0x88, 0x00]));
	expect(framed.handlers.close).toHaveBeenCalled();
	expect(framed.stream.destroyed).toBe(true);

	const errored = await openSocket();
	errored.stream.emit('error', new Error('x'));
	expect(errored.handlers.close).toHaveBeenCalled();

	recordState('close-after-open-calls-close-handler', [
		{
			name: 'open socket close, close frame, and error notify handlers.close',
			input: { triggers: ['close', 'close-frame', 'error'] },
			output: {
				closeCalls: closed.handlers.close.mock.calls.length,
				frameDestroyed: framed.stream.destroyed,
				errorCalls: errored.handlers.close.mock.calls.length
			}
		}
	]);
});
