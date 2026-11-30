import { PassThrough, type Duplex } from 'node:stream';
import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	clientFrame,
	readFrames
} from '../../src/adapters/execution-runtimes/container-cdp-adapter/webSocketFrames';

const unitId = 'adapter.execution-runtimes-container-cdp-adapter-web-socket-frames';

function unmask(frame: Buffer, maskOffset: number): Buffer {
	const mask = frame.subarray(maskOffset, maskOffset + 4);
	const body = Buffer.from(frame.subarray(maskOffset + 4));
	for (let i = 0; i < body.length; i++) body[i] ^= mask[i % 4];
	return body;
}

function serverFrame(opcodeByte: number, payload: Buffer, marker?: 126 | 127): Buffer {
	if (marker === 127) {
		const head = Buffer.alloc(10);
		head[0] = opcodeByte;
		head[1] = 127;
		head.writeBigUInt64BE(BigInt(payload.length), 2);
		return Buffer.concat([head, payload]);
	}
	if (marker === 126 || payload.length >= 126) {
		const head = Buffer.alloc(4);
		head[0] = opcodeByte;
		head[1] = 126;
		head.writeUInt16BE(payload.length, 2);
		return Buffer.concat([head, payload]);
	}
	return Buffer.concat([Buffer.from([opcodeByte, payload.length]), payload]);
}

function makeMocks() {
	return { handlers: { message: vi.fn(), close: vi.fn() }, closed: vi.fn() };
}

function recordState(
	state: string,
	symbol: string,
	entry: { name: string; input: unknown; output: unknown }
) {
	recordExampleCases({ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` }, [
		entry
	]);
}

test('A small payload gets a 2-byte header, 4-byte mask and masked body', () => {
	const payload = Buffer.from('hello');
	const frame = clientFrame(1, payload);
	expect(frame.length).toBe(2 + 4 + 5);
	expect(frame[0]).toBe(0x81);
	expect(frame[1]).toBe(0x80 | 5);
	expect(unmask(frame, 2)).toEqual(Buffer.from('hello'));
	expect(payload.toString('utf8')).toBe('hello');
	recordState('client-frame-small-payload-is-masked', 'clientFrame', {
		name: 'small text payload is masked without mutating input',
		input: { opcode: 1, payload: 'hello' },
		output: { length: frame.length, firstByte: frame[0], secondByte: frame[1], unmasked: 'hello' }
	});
});

test('126..65535 bytes use marker 126 and a 16-bit length', () => {
	const frame = clientFrame(2, Buffer.alloc(300, 7));
	expect(frame[0]).toBe(0x82);
	expect(frame[1]).toBe(0x80 | 126);
	expect(frame.readUInt16BE(2)).toBe(300);
	expect(frame.length).toBe(4 + 4 + 300);
	const frame125 = clientFrame(2, Buffer.alloc(125, 3));
	const frame126 = clientFrame(2, Buffer.alloc(126, 3));
	expect(frame125[1]).toBe(0x80 | 125);
	expect(frame125.length).toBe(2 + 4 + 125);
	expect(frame126[1]).toBe(0x80 | 126);
	expect(frame126.readUInt16BE(2)).toBe(126);
	expect(frame126.length).toBe(4 + 4 + 126);
	recordState('client-frame-medium-payload-uses-16-bit-length', 'clientFrame', {
		name: 'boundary 125 uses 2-byte header while 126 and 300 use 16-bit length',
		input: { opcode: 2, lengths: [125, 126, 300] },
		output: {
			marker125: frame125[1],
			marker126: frame126[1],
			length300: frame.readUInt16BE(2),
			total300: frame.length
		}
	});
});

test('65536+ bytes use marker 127 and a 64-bit length', () => {
	const frame = clientFrame(1, Buffer.alloc(65_536, 1));
	expect(frame[1]).toBe(0x80 | 127);
	expect(frame.readBigUInt64BE(2)).toBe(65_536n);
	expect(frame.length).toBe(10 + 4 + 65_536);
	const frameMax16 = clientFrame(1, Buffer.alloc(65_535, 1));
	expect(frameMax16[1]).toBe(0x80 | 126);
	expect(frameMax16.readUInt16BE(2)).toBe(65_535);
	expect(frameMax16.length).toBe(4 + 4 + 65_535);
	recordState('client-frame-large-payload-uses-64-bit-length', 'clientFrame', {
		name: '65535 uses marker 126 while 65536 uses marker 127',
		input: { opcode: 1, lengths: [65_535, 65_536] },
		output: {
			marker65535: frameMax16[1],
			marker65536: frame[1],
			length65536: Number(frame.readBigUInt64BE(2)),
			total65536: frame.length
		}
	});
});

test('readFrames delivers each complete frame and returns the unread remainder', () => {
	const stream = new PassThrough() as Duplex;
	const { handlers, closed } = makeMocks();
	const partial = Buffer.from([0x81, 0x05, 0x61, 0x62]);
	const buffer = Buffer.concat([
		serverFrame(0x81, Buffer.from('hi')),
		serverFrame(0x81, Buffer.from('x')),
		partial
	]);
	const rest = readFrames(buffer, stream, handlers, closed);
	expect(handlers.message.mock.calls).toEqual([['hi'], ['x']]);
	expect(rest).toEqual(partial);
	expect(closed).not.toHaveBeenCalled();
	const body126 = 'a'.repeat(200);
	const body127 = 'b'.repeat(200);
	const extended = Buffer.concat([
		serverFrame(0x81, Buffer.from(body126), 126),
		serverFrame(0x81, Buffer.from(body127), 127)
	]);
	expect(readFrames(extended, stream, handlers, closed).length).toBe(0);
	expect(handlers.message.mock.calls.slice(2)).toEqual([[body126], [body127]]);
	recordState('read-frames-delivers-complete-text-messages-and-returns-remainder', 'readFrames', {
		name: 'complete small, 126-marker and 127-marker frames are delivered and partial retained',
		input: { messages: ['hi', 'x', '200-byte(126)', '200-byte(127)'], partialLength: 4 },
		output: { deliveredCount: handlers.message.mock.calls.length, remainderBytes: rest.length }
	});
});

test('Fragments are buffered until the final frame', () => {
	const stream = new PassThrough() as Duplex;
	const otherStream = new PassThrough() as Duplex;
	const { handlers, closed } = makeMocks();
	readFrames(serverFrame(0x01, Buffer.from('he')), stream, handlers, closed);
	expect(handlers.message).not.toHaveBeenCalled();
	readFrames(serverFrame(0x01, Buffer.from('z')), otherStream, handlers, closed);
	expect(handlers.message).not.toHaveBeenCalled();
	readFrames(serverFrame(0x80, Buffer.from('llo')), stream, handlers, closed);
	expect(handlers.message).toHaveBeenCalledTimes(1);
	expect(handlers.message).toHaveBeenCalledWith('hello');
	readFrames(serverFrame(0x80, Buffer.from('!')), otherStream, handlers, closed);
	expect(handlers.message).toHaveBeenLastCalledWith('z!');
	recordState('read-frames-joins-fragmented-messages', 'readFrames', {
		name: 'fragments join per stream without mixing concurrent streams',
		input: { stream1: ['he', 'llo'], stream2: ['z', '!'] },
		output: { messages: handlers.message.mock.calls.map(([text]) => text) }
	});
});

test('A ping is answered with a masked pong; other control frames are ignored', () => {
	const write = vi.fn();
	const stream = { write } as unknown as Duplex;
	const { handlers, closed } = makeMocks();
	readFrames(serverFrame(0x89, Buffer.from('pq')), stream, handlers, closed);
	expect(write).toHaveBeenCalledTimes(1);
	const pong = write.mock.calls[0][0] as Buffer;
	expect(pong[0]).toBe(0x8a);
	expect(pong[1]).toBe(0x82);
	expect(unmask(pong, 2).toString('utf8')).toBe('pq');
	expect(handlers.message).not.toHaveBeenCalled();
	readFrames(Buffer.from([0x8a, 0x00]), stream, handlers, closed);
	expect(write).toHaveBeenCalledTimes(1);
	expect(handlers.message).not.toHaveBeenCalled();
	expect(closed).not.toHaveBeenCalled();
	recordState('read-frames-answers-ping-and-ignores-control-frames', 'readFrames', {
		name: 'ping triggers masked pong reply and pong is ignored',
		input: { pingPayload: 'pq', pongBytes: [0x8a, 0x00] },
		output: { pongHeader: [pong[0], pong[1]], pongPayload: 'pq', writes: write.mock.calls.length }
	});
});

test('A close frame or an oversized frame calls closed and clears the buffer', () => {
	const stream = new PassThrough() as Duplex;
	const { handlers, closed } = makeMocks();
	const closeBuf = Buffer.concat([Buffer.from([0x88, 0x00]), serverFrame(0x81, Buffer.from('x'))]);
	expect(readFrames(closeBuf, stream, handlers, closed).length).toBe(0);
	expect(closed).toHaveBeenCalledTimes(1);
	expect(handlers.message).not.toHaveBeenCalled();
	const oversized = Buffer.alloc(10);
	oversized[0] = 0x81;
	oversized[1] = 127;
	oversized.writeBigUInt64BE(BigInt(20 * 1024 * 1024), 2);
	expect(readFrames(oversized, stream, handlers, closed).length).toBe(0);
	expect(closed).toHaveBeenCalledTimes(2);
	const short = Buffer.from([0x81]);
	const afterShort = readFrames(short, stream, handlers, closed);
	expect(afterShort).toEqual(short);
	expect(closed).toHaveBeenCalledTimes(2);
	expect(handlers.message).not.toHaveBeenCalled();
	recordState('read-frames-signals-close-on-close-frame-or-oversize', 'readFrames', {
		name: 'close and oversized headers signal close while short buffer is returned untouched',
		input: { closeFollowedByText: true, oversizedBytes: 20 * 1024 * 1024, shortLength: 1 },
		output: { closedCalls: closed.mock.calls.length, shortReturnedLength: afterShort.length }
	});
});
