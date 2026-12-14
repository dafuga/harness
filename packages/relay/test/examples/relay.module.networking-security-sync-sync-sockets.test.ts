import { test, vi } from 'vitest';
import { expect } from '../../../../test/verificationExpect';
import { recordExampleCases } from '../../../../test/support/recordExampleCases';
import { toBase64Url } from '../../../remote/src/index';
import { SyncSockets } from '../../src/lib/networking-security/sync/SyncSockets';

const UNIT = 'relay.module.networking-security-sync-sync-sockets';
const SYMBOL = 'SyncSockets';
const scope = toBase64Url(new Uint8Array(16).fill(1));
/** Constructor inputs that the tested paths never read. */
const unused = {} as never;

const meta = (state: string) => ({
	unitId: UNIT,
	symbol: SYMBOL,
	state,
	evidence: 'examples-cases',
	file: `${state}.json`
});

/** Turns typed arrays and sets into plain arrays for the recorded output. */
const wire = (value: unknown): unknown =>
	value instanceof Uint8Array || value instanceof Set ? Array.from(value) : value;

const callsOf = (spy: { mock: { calls: unknown[][] } }): unknown[][] =>
	spy.mock.calls.map((args) => args.map(wire));

function socketStub(scopes: string[] = []) {
	return {
		close: vi.fn(),
		send: vi.fn(),
		serializeAttachment: vi.fn(),
		deserializeAttachment: () => ({ device: 'd1', scopes })
	};
}

test('Closes a subscribe message that is too large', () => {
	const socket = socketStub();
	const sockets = new SyncSockets(unused, unused);
	const returned = sockets.subscribe(socket as never, 'x'.repeat(4097), 1000);
	expect(socket.close).toHaveBeenCalledWith(1009, 'too-large');
	expect(socket.send).not.toHaveBeenCalled();
	expect(returned).toBeUndefined();
	recordExampleCases(meta('closes-a-subscribe-message-that-is-too-large'), [
		{
			name: 'text of 4097 characters, one over the limit',
			input: { textLength: 4097, now: 1000 },
			output: {
				returned: returned !== undefined,
				closed: callsOf(socket.close),
				sent: callsOf(socket.send)
			}
		}
	]);
});

test('Closes a message that is not a subscribe', () => {
	const sockets = new SyncSockets(unused, unused);
	const hello = socketStub();
	const notJson = socketStub();
	const helloReturn = sockets.subscribe(hello as never, '{"t":"hello"}', 1000);
	const notJsonReturn = sockets.subscribe(notJson as never, 'not json', 1000);
	expect(hello.close).toHaveBeenCalledWith(1008, 'invalid');
	expect(notJson.close).toHaveBeenCalledWith(1008, 'invalid');
	expect(helloReturn).toBeUndefined();
	expect(notJsonReturn).toBeUndefined();
	recordExampleCases(meta('closes-a-message-that-is-not-a-subscribe'), [
		{
			name: 'JSON object whose type is hello',
			input: { text: '{"t":"hello"}', now: 1000 },
			output: {
				returned: helloReturn !== undefined,
				closed: callsOf(hello.close),
				sent: callsOf(hello.send)
			}
		},
		{
			name: 'text that is not JSON',
			input: { text: 'not json', now: 1000 },
			output: {
				returned: notJsonReturn !== undefined,
				closed: callsOf(notJson.close),
				sent: callsOf(notJson.send)
			}
		}
	]);
});

test('Subscribes to valid scopes and replays the ring', () => {
	const socket = socketStub();
	const ring = { head: () => 7, since: vi.fn(() => [Uint8Array.of(9)]) };
	const sockets = new SyncSockets(unused, ring as never);
	const text = JSON.stringify({ t: 'subscribe', scopes: [scope, 'bad'], after: 3 });
	const returned = sockets.subscribe(socket as never, text, 1000);
	expect(socket.serializeAttachment).toHaveBeenCalledWith({ device: 'd1', scopes: [scope] });
	expect(ring.since).toHaveBeenCalledWith(3, new Set([scope]), 1000);
	expect(socket.send).toHaveBeenNthCalledWith(1, '{"t":"subscribed","ring":7}');
	expect(socket.send).toHaveBeenNthCalledWith(2, Uint8Array.of(9));
	expect(returned).toBeUndefined();
	recordExampleCases(meta('subscribes-to-valid-scopes-and-replays-the-ring'), [
		{
			name: 'one valid scope and one invalid scope, resume after ring 3',
			input: { text, now: 1000, head: 7 },
			output: {
				returned: returned !== undefined,
				attached: callsOf(socket.serializeAttachment),
				replayed: callsOf(ring.since),
				sent: callsOf(socket.send)
			}
		}
	]);
});

test('Pokes only the viewers of a scope', () => {
	const viewer = socketStub([scope]);
	const other = socketStub([]);
	const state = { getWebSockets: () => [viewer, other] } as never;
	const sockets = new SyncSockets(state, unused);
	const returned = sockets.poke(scope, 5, 'notes');
	expect(viewer.send).toHaveBeenCalledWith(
		JSON.stringify({ t: 'poke', scope, seq: 5, kind: 'notes' })
	);
	expect(other.send).not.toHaveBeenCalled();
	expect(returned).toBeUndefined();
	recordExampleCases(meta('pokes-only-the-viewers-of-a-scope'), [
		{
			name: 'one viewer holds the scope, one holds no scope',
			input: { scope, seq: 5, kind: 'notes' },
			output: {
				returned: returned !== undefined,
				viewer: callsOf(viewer.send),
				other: callsOf(other.send)
			}
		}
	]);
});
